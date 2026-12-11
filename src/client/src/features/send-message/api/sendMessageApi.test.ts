import { describe, expect, it } from 'vitest'
import type { IRealtimeApi } from '@/entities/session'
import { createSendMessageApi } from './sendMessageApi'

const MESSAGE = '0193a1b2-0000-7000-8000-000000000001'

function realtime(reply: unknown): IRealtimeApi & { readonly sent: unknown[] } {
  const sent: unknown[] = []
  return {
    sent,
    connect: () => () => undefined,
    send: (type, payload, replyType) => {
      sent.push({ type, payload, replyType })
      return Promise.resolve(JSON.parse(JSON.stringify(reply)) as never)
    },
  }
}

const ENVELOPE = { v: 1, messageId: MESSAGE }

describe('features/send-message : trame msg.send (MSG-27, ADR 0046)', () => {
  it('MSG-27 : msg.send porte l’enveloppe et senderSeq ; msg.ack se lit, date en millisecondes', async () => {
    const api = realtime({
      messageId: MESSAGE,
      serverSeq: 7,
      serverReceivedAt: '2026-11-29T10:00:00.123Z',
      timestampToken: { signature: 'jeton vérifié à la réception, par msg.new' },
    })

    await expect(createSendMessageApi(api).transmit(ENVELOPE, 3)).resolves.toEqual({
      messageId: MESSAGE,
      serverSeq: 7,
      serverReceivedAt: Date.parse('2026-11-29T10:00:00.123Z'),
    })
    expect(api.sent).toEqual([
      { type: 'msg.send', payload: { envelope: ENVELOPE, senderSeq: 3 }, replyType: 'msg.ack' },
    ])
  })

  it.each([
    [
      'un champ en trop',
      {
        messageId: MESSAGE,
        serverSeq: 7,
        serverReceivedAt: '2026-11-29T10:00:00Z',
        timestampToken: {},
        x: 1,
      },
    ],
    [
      'un serverSeq de 0',
      {
        messageId: MESSAGE,
        serverSeq: 0,
        serverReceivedAt: '2026-11-29T10:00:00Z',
        timestampToken: {},
      },
    ],
    [
      'une date illisible',
      { messageId: MESSAGE, serverSeq: 7, serverReceivedAt: 'hier', timestampToken: {} },
    ],
    [
      'un jeton absent (NR-03)',
      { messageId: MESSAGE, serverSeq: 7, serverReceivedAt: '2026-11-29T10:00:00Z' },
    ],
  ])('SEC-01 : un msg.ack avec %s est refusé', async (_cas, reply) => {
    await expect(createSendMessageApi(realtime(reply)).transmit(ENVELOPE, 3)).rejects.toThrow()
  })

  it('CNV-09, ADR 0056 (décision 7) : typing porte la seule conversation et attend ack', async () => {
    const api = realtime({})
    await createSendMessageApi(api).typing('0193a1b2-0000-7000-8000-0000000000c1')
    expect(api.sent).toEqual([
      {
        type: 'typing',
        payload: { conversationId: '0193a1b2-0000-7000-8000-0000000000c1' },
        replyType: undefined,
      },
    ])
  })
})
