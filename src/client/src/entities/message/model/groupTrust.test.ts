import { describe, expect, it, vi } from 'vitest'
import type { ContactRegistry } from '@/entities/contact/@x/message'
import type { KeyStore, ObservedKey, ServedGroupOp } from '@/shared/crypto'
import type { RecordedCertificate } from '../api/IMessagesApi'
import { trustedGroupOp } from './groupTrust'

const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
const SERIAL = 'MDEyMzQ1Njc4OWFiY2RlZg'
const AT = 1_794_010_200_000

const op: ServedGroupOp = {
  conversationId: '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9',
  seq: 2,
  actorId: BOB,
  type: 2,
  prevHash: 'A'.repeat(43),
  actorCertSerial: SERIAL,
  targets: ['0192f7a1-ffff-7000-8000-0000000ca201'],
  name: '',
  at: AT,
  signature: 'A'.repeat(86),
}

const recorded: RecordedCertificate = {
  serial: SERIAL,
  issuerKeyId: 'AAAAAAAAAAA',
  subjectId: BOB,
  username: 'bob',
  ikPublic: 'B'.repeat(43),
  notBefore: 0,
  notAfter: 1,
  usage: 3,
  signature: 'A'.repeat(86),
  revokedAt: null,
}

const signer: ObservedKey = { certSerial: new Uint8Array(16), ikPublic: new Uint8Array(32).fill(7) }

function deps(changes: {
  readonly verdict?: 'first' | 'known' | 'changed'
  readonly listed?: number | null
  readonly served?: RecordedCertificate | undefined
  readonly key?: ObservedKey | null
}) {
  const compare = vi.fn(() => Promise.resolve(changes.verdict ?? 'known'))
  const verify = vi.fn(() => Promise.resolve(changes.key === undefined ? signer : changes.key))
  return {
    compare,
    verify,
    deps: {
      store: {} as unknown as KeyStore,
      contacts: { compare } as unknown as ContactRegistry,
      certificate: () => Promise.resolve('served' in changes ? changes.served : recorded),
      revocation: () => Promise.resolve(changes.listed ?? null),
      verify,
    },
  }
}

describe('trustedGroupOp (GRP-12, ADR 0051 décision 8)', () => {
  it('GRP-12 : une opération vérifiée, signée par la clé connue du registre, est crue', async () => {
    const { deps: d, compare } = deps({})

    expect(await trustedGroupOp(d, op)).toBe('trusted')
    expect(compare).toHaveBeenCalledWith(BOB, signer, false)
  })

  it('KEY-50 : un premier contact est accepté', async () => {
    expect(await trustedGroupOp(deps({ verdict: 'first' }).deps, op)).toBe('trusted')
  })

  it('KEY-51 (décision 8) : une clé changée met le groupe en attente de son acceptation', async () => {
    expect(await trustedGroupOp(deps({ verdict: 'changed' }).deps, op)).toBe('key_changed')
  })

  it('GRP-13 : un certificat introuvable ou une signature fausse ne donnent aucune confiance', async () => {
    expect(await trustedGroupOp(deps({ served: undefined }).deps, op)).toBe('untrusted')
    expect(await trustedGroupOp(deps({ key: null }).deps, op)).toBe('untrusted')
  })

  it('KEY-14 : la révocation retenue est la plus ancienne du certificat servi et de la CRL', async () => {
    const {
      deps: d,
      verify,
      compare,
    } = deps({
      served: { ...recorded, revokedAt: AT + 9_000 },
      listed: AT + 5_000,
    })

    await trustedGroupOp(d, op)

    expect(verify).toHaveBeenCalledWith(
      d.store,
      op,
      expect.objectContaining({ revokedAt: AT + 5_000 }),
    )
    expect(compare).toHaveBeenCalledWith(BOB, signer, true)
  })

  it('KEY-13, AUTH-52 : une CRL périmée sans action récente laisse l’opération en attente (l’erreur remonte)', async () => {
    const stale = new Error('périmée')
    const { deps: d } = deps({})

    await expect(
      trustedGroupOp({ ...d, revocation: () => Promise.reject(stale) }, op),
    ).rejects.toBe(stale)
  })
})
