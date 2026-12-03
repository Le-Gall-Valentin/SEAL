import { describe, expect, it } from 'vitest'
import type { IRealtimeApi } from '@/entities/session'
import { createSendReceiptsApi } from './sendReceiptsApi'

const RECEIPT = {
  kind: 1 as const,
  messageId: '0193a1b2-0000-7000-8000-000000000009',
  conversationId: '0193a1b2-0000-7000-8000-000000000003',
  recipientId: '0192f7a1-ffff-7000-8000-00000000a11c',
  recipientCertSerial: 'A'.repeat(22),
  payloadHash: 'A'.repeat(43),
  at: Date.parse('2026-12-02T10:00:00.250Z'),
  signature: 'A'.repeat(86),
}

function realtime(reply: unknown) {
  const sent: unknown[] = []
  const api: IRealtimeApi & { readonly sent: unknown[] } = {
    sent,
    connect: () => () => undefined,
    send: (type, payload, replyType) => {
      sent.push({ type, payload, replyType })
      return Promise.resolve(reply as never)
    },
  }
  return api
}

describe('features/send-receipts : trame receipt.send (NR-04, ADR 0049 décision 10)', () => {
  it('NR-04 : un lot part en une trame, date en ISO 8601, sans recipientId (le compte de la session)', async () => {
    const api = realtime({})

    await createSendReceiptsApi(api).send([RECEIPT])

    expect(api.sent).toEqual([
      {
        type: 'receipt.send',
        payload: {
          receipts: [
            {
              kind: 1,
              messageId: RECEIPT.messageId,
              conversationId: RECEIPT.conversationId,
              recipientCertSerial: RECEIPT.recipientCertSerial,
              payloadHash: RECEIPT.payloadHash,
              at: '2026-12-02T10:00:00.250Z',
              signature: RECEIPT.signature,
            },
          ],
        },
        replyType: 'ack',
      },
    ])
  })
})
