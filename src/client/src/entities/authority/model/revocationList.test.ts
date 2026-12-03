import { readFileSync } from 'node:fs'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { KeyStore, ServedCrl } from '@/shared/crypto'
import type { IAuthorityApi } from '../api/IAuthorityApi'
import { readRevocationList, StaleRevocationListError } from './revocationList'
import { AUTHORITY_QUERY_KEY } from './useAuthorityCheck'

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

  it('KEY-13 : tant que nextUpdate n’est pas passé, elle sert du cache, même sans action', async () => {
    const { client, api, store, calls } = setup()
    await readRevocationList(client, api, store, true, fresh)

    await readRevocationList(client, api, store, false, SERVED.nextUpdate - 1)

    expect(calls.count).toBe(1)
  })

  it('KEY-13, AUTH-52 : absente ou périmée, elle ne se relit qu’après une action ; sinon le message attend', async () => {
    const { client, api, store, calls } = setup()

    await expect(readRevocationList(client, api, store, false, fresh)).rejects.toBeInstanceOf(
      StaleRevocationListError,
    )
    await readRevocationList(client, api, store, true, fresh)
    await expect(
      readRevocationList(client, api, store, false, SERVED.nextUpdate),
    ).rejects.toBeInstanceOf(StaleRevocationListError)
    // Après une action, elle se relit ; servie déjà périmée, le message attend encore (échec fermé).
    await expect(
      readRevocationList(client, api, store, true, SERVED.nextUpdate),
    ).rejects.toBeInstanceOf(StaleRevocationListError)

    expect(calls.count).toBe(2)
  })

  it('KEY-11, ADR 0049 (décision 8) : une liste mal signée bloque l’application comme un changement d’Autorité', async () => {
    const { client, api, store } = setup({ ...SERVED, nextUpdate: SERVED.nextUpdate + 1 })

    await expect(readRevocationList(client, api, store, true, fresh)).rejects.toThrow()
    expect(client.getQueryData(AUTHORITY_QUERY_KEY)).toBe('invalid')
  })
})
