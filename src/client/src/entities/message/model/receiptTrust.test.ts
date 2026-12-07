import { describe, expect, it, vi } from 'vitest'
import type { ContactRegistry } from '@/entities/contact/@x/message'
import type { KeyStore, ObservedKey } from '@/shared/crypto'
import type { RecordedCertificate, ReceiptView } from '../api/IMessagesApi'
import { splitRevocation } from './openerSupport'
import { receiptFitsMessage, type ReceiptSubject, trustedReceipt } from './receiptTrust'

const ALICE = '0192f7a1-ffff-7000-8000-00000000a11c'
const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
const CAROL = '0192f7a1-ffff-7000-8000-0000000ca201'
const MESSAGE = '01a1b34e-fa60-70d1-92d3-d4d5d6d7d8d9'
const RECEIVED = 1_794_009_661_500
const SERIAL = 'MDEyMzQ1Njc4OWFiY2RlZg'

const subject: ReceiptSubject = {
  messageId: MESSAGE,
  senderId: ALICE,
  serverReceivedAt: RECEIVED,
  payloadHash: new Uint8Array(32),
  recipientIds: [ALICE, BOB],
}

const receipt: ReceiptView = {
  kind: 2,
  messageId: MESSAGE,
  conversationId: '0192f7a1-ffff-7000-8000-00000000c0c0',
  recipientId: BOB,
  recipientCertSerial: SERIAL,
  payloadHash: 'A'.repeat(43),
  at: RECEIVED + 1_000,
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

describe('receiptFitsMessage (ADR 0049, décision 19)', () => {
  it('NR-04 : un accusé du destinataire signé, daté à l’arrivée du message ou après, tient au message', () => {
    expect(receiptFitsMessage(receipt, subject)).toBe(true)
    expect(receiptFitsMessage({ ...receipt, at: RECEIVED }, subject)).toBe(true)
  })

  it.each<[string, ReceiptView]>([
    ['daté avant l’arrivée du message', { ...receipt, at: RECEIVED - 1 }],
    ['d’un compte absent des destinataires signés', { ...receipt, recipientId: CAROL }],
    ['de l’émetteur lui-même', { ...receipt, recipientId: ALICE }],
    ['d’un autre message', { ...receipt, messageId: '01a1b34e-fa60-70d1-92d3-000000000000' }],
  ])('NR-04 : un accusé %s ne tient pas au message', (_name, candidate) => {
    expect(receiptFitsMessage(candidate, subject)).toBe(false)
  })
})

describe('trustedReceipt (ADR 0049, décisions 13, 19 et 22)', () => {
  it('NR-04 : un accusé vérifié, signé par la clé connue du registre, est cru avec le certificat qui le vérifie', async () => {
    const { deps: d, compare } = deps({})

    expect(await trustedReceipt(d, receipt, subject)).toEqual(splitRevocation(recorded).certificate)
    expect(compare).toHaveBeenCalledWith(BOB, signer, false)
  })

  it('KEY-50 : un premier contact est accepté', async () => {
    expect(await trustedReceipt(deps({ verdict: 'first' }).deps, receipt, subject)).not.toBeNull()
  })

  it('KEY-51 : un accusé signé par une autre clé que celle du registre n’est pas cru (certificat neuf de l’Autorité)', async () => {
    expect(await trustedReceipt(deps({ verdict: 'changed' }).deps, receipt, subject)).toBeNull()
  })

  it('NR-04 : un accusé qui ne tient pas au message n’est même pas vérifié', async () => {
    const { deps: d, verify } = deps({})

    expect(await trustedReceipt(d, { ...receipt, at: RECEIVED - 1 }, subject)).toBeNull()
    expect(verify).not.toHaveBeenCalled()
  })

  it('NR-04 : un certificat introuvable ou une signature fausse ne donnent aucun accusé', async () => {
    expect(await trustedReceipt(deps({ served: undefined }).deps, receipt, subject)).toBeNull()
    expect(await trustedReceipt(deps({ key: null }).deps, receipt, subject)).toBeNull()
  })

  it('KEY-14 (décision 22) : la révocation retenue est la plus ancienne du certificat servi et de la CRL', async () => {
    const {
      deps: d,
      verify,
      compare,
    } = deps({
      served: { ...recorded, revokedAt: RECEIVED + 9_000 },
      listed: RECEIVED + 5_000,
    })

    await trustedReceipt(d, receipt, subject)

    expect(verify).toHaveBeenCalledWith(
      d.store,
      receipt,
      expect.objectContaining({ revokedAt: RECEIVED + 5_000 }),
      subject.payloadHash,
    )
    // Révoqué depuis : une IK acceptée auparavant reste connue (KEY-34), un premier contact non (ADR 0047).
    expect(compare).toHaveBeenCalledWith(BOB, signer, true)
  })

  it('KEY-13 : une CRL périmée sans action récente laisse l’accusé en attente (l’erreur remonte, rien n’est mémorisé)', async () => {
    const stale = new Error('périmée')
    const { deps: d } = deps({})

    await expect(
      trustedReceipt({ ...d, revocation: () => Promise.reject(stale) }, receipt, subject),
    ).rejects.toBe(stale)
  })
})
