import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { ReceiptView } from '../api/IMessagesApi'
import { receiveReceipts } from './receiptsCache'
import { BOB, CONV, ME, RECEIVED } from './testing/fakeOpen'
import { setup } from './testing/harness'
import { useReceiptMarks } from './useReceiptMarks'
import type { MessageView } from './verifyIncoming'

// NR-04 : la cryptographie des accusés est éprouvée dans shared/crypto ; ici, la signature factice dit s'ils valent.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  verifyReceiptFrom: (await import('./testing/fakeOpen')).fakeVerifyReceiptFrom,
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
})
