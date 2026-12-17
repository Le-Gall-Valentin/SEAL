import { readFileSync } from 'node:fs'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { KeyStore, ServedCrl } from '@/shared/crypto'
import type { IAuthorityApi } from '../api/IAuthorityApi'
import { readRevocationList, REVOCATION_LIST_KEY, StaleRevocationListError } from './revocationList'
import { AUTHORITY_QUERY_KEY, revocationListInvalid } from './authorityState'
import { checkAuthorityAndList } from './useAuthorityCheck'

// CRL de deux entrées de vectors/non-repudiation.json, signée par l'Autorité des vecteurs (seed RFC 8032, test 1).
const VECTORS = JSON.parse(
  readFileSync(
    new URL('../../../../../protocol/vectors/non-repudiation.json', import.meta.url),
    'utf8',
  ),
) as {
  keys: { ca: { publicKey: string } }
  crls: {
    fields: {
      issuedAt: string
      nextUpdate: string
      revoked: { serial: string; revokedAt: string; reason: number }[]
    }
    signature: string
  }[]
}
const VECTOR = VECTORS.crls[1]
if (VECTOR === undefined) {
  throw new Error('vecteurs : CRL absente')
}
const SERVED: ServedCrl = {
  issuedAt: Number(VECTOR.fields.issuedAt),
  nextUpdate: Number(VECTOR.fields.nextUpdate),
  revoked: VECTOR.fields.revoked.map((entry) => ({ ...entry, revokedAt: Number(entry.revokedAt) })),
  signature: VECTOR.signature,
}
const AUTHORITY = Uint8Array.from(Buffer.from(VECTORS.keys.ca.publicKey, 'base64url'))
const SERIAL = VECTOR.fields.revoked[0]?.serial ?? ''

function setup(served: ServedCrl = SERVED) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const calls = { count: 0 }
  const api: IAuthorityApi = {
    fetchAuthority: () => Promise.reject(new Error('non attendu')),
    fetchRevocationList: () => {
      calls.count += 1
      return Promise.resolve(served)
    },
    fetchTreeHead: () => Promise.reject(new Error('non attendu')),
    fetchInclusion: () => Promise.reject(new Error('non attendu')),
    fetchConsistency: () => Promise.reject(new Error('non attendu')),
  }
  const store = { loadAuthority: () => Promise.resolve(AUTHORITY) } as unknown as KeyStore
  return { client, api, store, calls }
}

describe('entities/authority : liste de révocation (KEY-13, ADR 0049, décisions 7 et 8)', () => {
  const fresh = SERVED.issuedAt + 1_000

  it('KEY-13 : lue après une action, vérifiée par l’Autorité épinglée, elle rend la révocation de chaque numéro', async () => {
    const { client, api, store, calls } = setup()

    const crl = await readRevocationList(client, api, store, true, fresh)

    expect(calls.count).toBe(1)
    expect(crl.revokedAt(SERIAL)).toBe(Number(VECTOR.fields.revoked[0]?.revokedAt))
  })

  // ADR 0049 (décision 21) : sa fraîcheur se juge au temps écoulé sur l'appareil depuis la lecture, borné par sa durée
  // signée (nextUpdate − issuedAt), jamais par l'heure absolue du serveur.
  const lifetime = SERVED.nextUpdate - SERVED.issuedAt
  const readAt = 5_000

  it('KEY-13 : pendant sa durée signée depuis la lecture, elle sert du cache, même sans action', async () => {
    const { client, api, store, calls } = setup()
    await readRevocationList(client, api, store, true, readAt)

    await readRevocationList(client, api, store, false, readAt + lifetime - 1)

    expect(calls.count).toBe(1)
  })

  it('KEY-13, AUTH-52 : absente ou périmée, elle ne se relit qu’après une action ; sinon le message attend', async () => {
    const { client, api, store, calls } = setup()

    await expect(readRevocationList(client, api, store, false, readAt)).rejects.toBeInstanceOf(
      StaleRevocationListError,
    )
    await readRevocationList(client, api, store, true, readAt)
    await expect(
      readRevocationList(client, api, store, false, readAt + lifetime),
    ).rejects.toBeInstanceOf(StaleRevocationListError)
    await readRevocationList(client, api, store, true, readAt + lifetime)

    expect(calls.count).toBe(2)
  })

  it('ADR 0049 (décision 21) : une horloge d’appareil décalée d’heures ne rend pas périmée une liste qui vient d’être lue', async () => {
    const { client, api, store } = setup()
    const ahead = SERVED.nextUpdate + 5 * 3_600_000

    const crl = await readRevocationList(client, api, store, true, ahead)

    expect(crl.revokedAt(SERIAL)).toBe(Number(VECTOR.fields.revoked[0]?.revokedAt))
    await readRevocationList(client, api, store, false, ahead + lifetime - 1)
  })

  it('KEY-13 (audit F5) : gardée en cache tant qu’elle vaut, même sans écran qui l’observe', async () => {
    const { client, api, store } = setup()

    await readRevocationList(client, api, store, true, readAt)

    // Option explicite : hors navigateur, TanStack garde déjà tout sans limite par défaut.
    expect(client.getQueryCache().find({ queryKey: REVOCATION_LIST_KEY })?.options.gcTime).toBe(
      Number.POSITIVE_INFINITY,
    )
  })

  it('KEY-11, ADR 0049 (décision 8) : une liste mal signée bloque l’application comme un changement d’Autorité', async () => {
    const { client, api, store } = setup({ ...SERVED, nextUpdate: SERVED.nextUpdate + 1 })

    await expect(readRevocationList(client, api, store, true, fresh)).rejects.toThrow()
    expect(client.getQueryData(AUTHORITY_QUERY_KEY)).toBe('invalid')
  })

  it('KEY-11 (audit F3) : le blocage dure, même quand l’Autorité est relue au retour sur l’onglet', async () => {
    const { client, api, store } = setup({ ...SERVED, nextUpdate: SERVED.nextUpdate + 1 })
    await expect(readRevocationList(client, api, store, true, readAt)).rejects.toThrow()
    let fetched = false
    const relisted = {
      ...api,
      fetchAuthority: () => {
        fetched = true
        return Promise.reject(new Error('non attendu'))
      },
    }

    expect(revocationListInvalid(client)).toBe(true)
    expect(await checkAuthorityAndList(client, relisted, store, new AbortController().signal)).toBe(
      'invalid',
    )
    expect(fetched).toBe(false)
  })
})
