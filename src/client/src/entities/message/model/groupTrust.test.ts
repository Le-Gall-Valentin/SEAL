import { describe, expect, it, vi } from 'vitest'
import type { ContactRegistry } from '@/entities/contact/@x/message'
import type { KeyStore, ObservedKey, ServedGroupOp } from '@/shared/crypto'
import type { RecordedCertificate } from '../api/IMessagesApi'
import { trustedGroupOp } from './groupTrust'

const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
const ME = '0192f7a1-ffff-7000-8000-00000000a11c'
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

const signer: ObservedKey = {
  certSerial: new Uint8Array(16),
  ikPublic: new Uint8Array(32).fill(7),
  notBefore: 0,
}

function deps(changes: {
  readonly verdict?: 'first' | 'known' | 'changed'
  readonly listed?: number | null
  readonly served?: RecordedCertificate | undefined
  readonly key?: ObservedKey | null
  readonly ownIk?: Uint8Array | null
  readonly createdAt?: number
}) {
  const observe = vi.fn(() => Promise.resolve(changes.verdict ?? 'known'))
  const compareHistoric = vi.fn(() => Promise.resolve(changes.verdict ?? 'known'))
  const verify = vi.fn(() => Promise.resolve(changes.key === undefined ? signer : changes.key))
  const ownIk = changes.ownIk === undefined ? new Uint8Array(32).fill(1) : changes.ownIk
  const loadKeyring = vi.fn(() =>
    Promise.resolve(
      ownIk === null
        ? undefined
        : { identityPublicKey: ownIk, createdAt: changes.createdAt ?? AT + 1 },
    ),
  )
  return {
    observe,
    compareHistoric,
    verify,
    deps: {
      me: ME,
      store: { loadKeyring } as unknown as KeyStore,
      contacts: { observe, compareHistoric } as unknown as ContactRegistry,
      certificate: () => Promise.resolve('served' in changes ? changes.served : recorded),
      revocation: () => Promise.resolve(changes.listed ?? null),
      verify,
    },
  }
}

describe('trustedGroupOp (GRP-12, ADR 0051 décision 8, ADR 0052 décision 2)', () => {
  it('GRP-12, ADR 0052 : sous un certificat valide, la clé de l’acteur s’observe dans le registre ; connue, l’opération est crue', async () => {
    const { deps: d, observe, compareHistoric } = deps({})

    expect(await trustedGroupOp(d, op)).toBe('trusted')
    expect(observe).toHaveBeenCalledWith(BOB, signer)
    expect(compareHistoric).not.toHaveBeenCalled()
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

  it('KEY-14, ADR 0052 : la révocation retenue est la plus ancienne du certificat servi et de la CRL ; révoqué depuis, la clé se juge sans rien écrire', async () => {
    const {
      deps: d,
      verify,
      observe,
      compareHistoric,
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
    expect(compareHistoric).toHaveBeenCalledWith(BOB, signer, AT)
    expect(observe).not.toHaveBeenCalled()
  })

  it('ADR 0053 décision 3 : révoqué depuis, une IK jamais vue d’un contact rencontré avant at rend l’opération non crue, pas une clé changée sans issue', async () => {
    expect(await trustedGroupOp(deps({ verdict: 'changed', listed: AT + 5_000 }).deps, op)).toBe(
      'untrusted',
    )
  })

  it('ADR 0052 décision 2 : une opération de soi signée par l’IK du trousseau est crue, sans le registre', async () => {
    const { deps: d, observe, compareHistoric } = deps({ ownIk: signer.ikPublic })

    expect(await trustedGroupOp(d, { ...op, actorId: ME })).toBe('trusted')
    expect(observe).not.toHaveBeenCalled()
    expect(compareHistoric).not.toHaveBeenCalled()
  })

  it('ADR 0052 décision 2, KEY-34 : une autre IK de soi n’est crue que sous un certificat révoqué depuis, pour une opération antérieure à l’identité actuelle', async () => {
    expect(await trustedGroupOp(deps({}).deps, { ...op, actorId: ME.toUpperCase() })).toBe(
      'untrusted',
    )
    expect(await trustedGroupOp(deps({ listed: AT + 5_000 }).deps, { ...op, actorId: ME })).toBe(
      'trusted',
    )
    expect(
      await trustedGroupOp(deps({ listed: AT + 5_000, createdAt: AT }).deps, {
        ...op,
        actorId: ME,
      }),
    ).toBe('untrusted')
  })

  it('ADR 0052 décision 2 : sans trousseau, une opération de soi reste en attente (l’erreur remonte)', async () => {
    await expect(
      trustedGroupOp(deps({ ownIk: null }).deps, { ...op, actorId: ME }),
    ).rejects.toThrow()
  })

  it('KEY-13, AUTH-52 : une CRL périmée sans action récente laisse l’opération en attente (l’erreur remonte)', async () => {
    const stale = new Error('périmée')
    const { deps: d } = deps({})

    await expect(
      trustedGroupOp({ ...d, revocation: () => Promise.reject(stale) }, op),
    ).rejects.toBe(stale)
  })
})
