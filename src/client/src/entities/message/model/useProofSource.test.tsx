import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { ReceiptView } from '../api/IMessagesApi'
import { messagesKey } from './messageCache'
import { receiptsKey } from './receiptsCache'
import { BOB, CONV, ME, RECEIVED } from './testing/fakeOpen'
import { item, setup } from './testing/harness'
import { useProofSource } from './useProofSource'
import type { MessageView } from './verifyIncoming'

// NR-04 : la vérification des accusés est éprouvée dans shared/crypto ; la signature factice dit s'ils valent.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  verifyReceiptFrom: (await import('./testing/fakeOpen')).fakeVerifyReceiptFrom,
  verifyCrl: (await import('./testing/fakeOpen')).fakeVerifyCrl,
}))

const MESSAGE = '0193a1b2-0000-7000-8000-000000000001'

function view(senderId: string): MessageView {
  return {
    messageId: MESSAGE,
    serverSeq: 1,
    serverReceivedAt: RECEIVED,
    status: 'verified',
    senderId,
    claimedSenderId: senderId,
    body: 'texte',
    signerIkPublic: null,
    payloadHash: new Uint8Array(32),
    recipientIds: [ME, BOB],
  }
}

function receipt(signature: string): ReceiptView {
  return {
    kind: 2,
    messageId: MESSAGE,
    conversationId: CONV,
    recipientId: BOB,
    recipientCertSerial: 'EBESExQVFhcYGRobHB0eHw',
    payloadHash: 'A'.repeat(43),
    at: RECEIVED + 1_000,
    signature,
  }
}

describe('entities/message : source de la preuve (NR-06, ADR 0049 décisions 14 et 15)', () => {
  it('NR-06 : enveloppe, jeton et certificat de l’émetteur ; pour son message, les seuls accusés vérifiés, avec leur certificat', async () => {
    const { client, wrapper } = setup([])
    client.setQueryData(messagesKey(CONV), { items: [item(1)], older: null })
    client.setQueryData(receiptsKey(MESSAGE), [receipt('A'.repeat(86)), receipt('forged')])
    const { result } = await renderHook(() => useProofSource(CONV, ME), { wrapper })

    const source = await result.current(view(ME))

    expect(source.envelope).toEqual(item(1).envelope)
    expect(source.timestampToken).toEqual(item(1).timestampToken)
    expect(source.senderCertificate).toMatchObject({ serial: 'EBESExQVFhcYGRobHB0eHw' })
    expect(source.senderCertificate).not.toHaveProperty('revokedAt')
    expect(source.receipts).toHaveLength(1)
    expect(source.receipts[0]).toMatchObject({
      signature: 'A'.repeat(86),
      recipientCertificate: { username: 'bob' },
    })
  })

  it('NR-06 : la preuve d’un message reçu ne porte aucun accusé ; un message absent du cache n’en donne aucune', async () => {
    const { client, wrapper } = setup([])
    client.setQueryData(messagesKey(CONV), { items: [item(1)], older: null })
    client.setQueryData(receiptsKey(MESSAGE), [receipt('A'.repeat(86))])
    const { result } = await renderHook(() => useProofSource(CONV, ME), { wrapper })

    expect((await result.current(view(BOB))).receipts).toEqual([])
    await expect(result.current({ ...view(BOB), messageId: 'absent' })).rejects.toThrow()
  })
})
