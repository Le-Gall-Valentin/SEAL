import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { ReceiptView } from '../api/IMessagesApi'
import { receiptsKey, receiveReceipts } from './receiptsCache'
import { BOB, CONV, ME, RECEIVED } from './testing/fakeOpen'
import { setup } from './testing/harness'
import { useReceiptMarks } from './useReceiptMarks'
import type { MessageView } from './verifyIncoming'

// NR-04 : la cryptographie des accusés est éprouvée dans shared/crypto ; ici, la signature factice dit s'ils valent.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  verifyReceiptFrom: (await import('./testing/fakeOpen')).fakeVerifyReceiptFrom,
  verifyCrl: (await import('./testing/fakeOpen')).fakeVerifyCrl,
}))

const MESSAGE = '0193a1b2-0000-7000-8000-000000000001'
const MINE: MessageView = {
  messageId: MESSAGE,
  serverSeq: 1,
  serverReceivedAt: RECEIVED,
  status: 'verified',
  senderId: ME,
  claimedSenderId: ME,
  body: 'texte',
  signerIkPublic: null,
  payloadHash: new Uint8Array(32),
  recipientIds: [ME, BOB],
}

function receipt(kind: 1 | 2, signature = 'A'.repeat(86)): ReceiptView {
  return {
    kind,
    messageId: MESSAGE,
    conversationId: CONV,
    recipientId: BOB,
    recipientCertSerial: 'EBESExQVFhcYGRobHB0eHw',
    payloadHash: 'A'.repeat(43),
    at: RECEIVED + 1_000,
    signature,
  }
}

describe('entities/message : « Distribué » et « Lu » de ses messages (NR-04, NR-05, ADR 0049 décision 13)', () => {
  it('NR-05 : l’accusé vérifié de Bob montre « Distribué », puis son READ relayé montre « Lu »', async () => {
    const { client, wrapper } = setup([], { receipts: new Map([[MESSAGE, [receipt(1)]]]) })
    const { result } = await renderHook(() => useReceiptMarks([MINE], ME), { wrapper })

    await expect.poll(() => result.current.get(MESSAGE)).toBe('delivered')
    receiveReceipts(client, [receipt(2)])
    await expect.poll(() => result.current.get(MESSAGE)).toBe('read')
  })

  it('NR-04 : un accusé que la vérification refuse ne montre rien', async () => {
    const { wrapper } = setup([], { receipts: new Map([[MESSAGE, [receipt(2, 'forged')]]]) })
    const { result } = await renderHook(() => useReceiptMarks([MINE], ME), { wrapper })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.get(MESSAGE)).toBeUndefined()
  })

  it('NR-05 : les messages des autres, ou en attente, ne lisent aucun accusé', async () => {
    const { wrapper, receiptReads } = setup([])
    const theirs = { ...MINE, senderId: BOB }
    const pending = { ...MINE, messageId: 'autre', status: 'pending' as const, payloadHash: null }
    await renderHook(() => useReceiptMarks([theirs, pending], ME), { wrapper })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(receiptReads).toEqual([])
  })

  it('AUTH-52 : une page passive ne lit pas les accusés ; la prochaine action les lit', async () => {
    const { wrapper, clock, receiptReads } = setup([], {
      receipts: new Map([[MESSAGE, [receipt(1)]]]),
    })
    const { result, rerender } = await renderHook(
      (props?: { readonly messages: readonly MessageView[] }) =>
        useReceiptMarks(props?.messages ?? [], ME),
      { wrapper, initialProps: { messages: [] as readonly MessageView[] } },
    )
    clock.at += 61_000

    await rerender({ messages: [MINE] })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(receiptReads).toEqual([])
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => result.current.get(MESSAGE)).toBe('delivered')
    expect(receiptReads).toEqual([MESSAGE])
  })

  it('KEY-51, ADR 0049 (décision 22) : un accusé signé par une autre clé que celle du registre ne montre rien', async () => {
    const { wrapper } = setup([], {
      receipts: new Map([[MESSAGE, [receipt(2)]]]),
      contacts: new Map([
        [
          BOB,
          {
            ownerId: ME,
            userId: BOB,
            certSerial: new Uint8Array(16).fill(1),
            ikPublic: new Uint8Array(32).fill(0x0c),
            notBefore: 0,
            firstSeenAt: 0,
            verifiedAt: null,
            pending: null,
            formerIkPublics: [],
          },
        ],
      ]),
    })
    const { result } = await renderHook(() => useReceiptMarks([MINE], ME), { wrapper })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.get(MESSAGE)).toBeUndefined()
  })

  it('NR-04, ADR 0049 (décision 19) : l’accusé cru d’un message, servi aussi pour un autre, ne marque que le sien', async () => {
    const other = '0193a1b2-0000-7000-8000-000000000002'
    const { wrapper } = setup([], {
      receipts: new Map([
        [MESSAGE, [receipt(2)]],
        [other, [receipt(2)]],
      ]),
    })
    const messages = [MINE, { ...MINE, messageId: other, serverSeq: 2 }]
    const { result } = await renderHook(() => useReceiptMarks(messages, ME), { wrapper })

    await expect.poll(() => result.current.get(MESSAGE)).toBe('read')
    expect(result.current.get(other)).toBeUndefined()
  })

  it('NR-04, ADR 0049 (décision 19) : un accusé daté avant l’arrivée du message ne montre rien', async () => {
    const { wrapper } = setup([], {
      receipts: new Map([[MESSAGE, [{ ...receipt(2), at: RECEIVED - 1 }]]]),
    })
    const { result } = await renderHook(() => useReceiptMarks([MINE], ME), { wrapper })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.get(MESSAGE)).toBeUndefined()
  })

  it('AUTH-52 : un accusé reçu sur une page passive, au certificat inconnu, se vérifie à la prochaine action', async () => {
    const { client, wrapper, clock, serials } = setup([])
    client.setQueryData<readonly ReceiptView[]>(receiptsKey(MESSAGE), [receipt(1)])
    const { result, rerender } = await renderHook(
      (props?: { readonly messages: readonly MessageView[] }) =>
        useReceiptMarks(props?.messages ?? [], ME),
      { wrapper, initialProps: { messages: [] as readonly MessageView[] } },
    )
    clock.at += 61_000

    await rerender({ messages: [MINE] })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.get(MESSAGE)).toBeUndefined()
    expect(serials).toEqual([])
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => result.current.get(MESSAGE)).toBe('delivered')
  })
})
