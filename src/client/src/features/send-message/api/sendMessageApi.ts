import { z } from 'zod'
import type { IRealtimeApi } from '@/entities/session'

/** MSG-27, ADR 0046 : l'accusé `msg.ack`, strict ; la date passe en millisecondes. */
const ACK = z
  .strictObject({
    messageId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
    serverSeq: z.int().min(1),
    serverReceivedAt: z.iso.datetime().transform((text) => Date.parse(text)),
    // NR-03, ADR 0049 : le jeton revient aussi par msg.new, où il est vérifié ; il n'est pas lu ici.
    timestampToken: z.record(z.string(), z.unknown()),
  })
  .transform(({ messageId, serverSeq, serverReceivedAt }) => ({
    messageId,
    serverSeq,
    serverReceivedAt,
  }))

/** Accusé `msg.ack` (MSG-27), la date en millisecondes. */
export type SendAck = z.infer<typeof ACK>

/** Port de la tranche send-message : `msg.send` sur la connexion temps réel, puis son accusé. */
export interface ISendMessageApi {
  /** `envelope` : l'enveloppe scellée (CDC 7.3), objet JSON qui porte son `messageId`. */
  transmit(envelope: { readonly messageId: string }, senderSeq: number): Promise<SendAck>
  /** CNV-09, ADR 0056 (décision 7) : trame `typing` éphémère, accusée par `ack`. */
  typing(conversationId: string): Promise<void>
}

export function createSendMessageApi(realtime: IRealtimeApi): ISendMessageApi {
  return {
    async transmit(envelope, senderSeq) {
      const reply = await realtime.send(
        'msg.send',
        {
          envelope: z.record(z.string(), z.json()).parse(JSON.parse(JSON.stringify(envelope))),
          senderSeq,
        },
        // ADR 0044 : seul msg.ack accuse msg.send.
        'msg.ack',
      )
      return ACK.parse(reply)
    },
    async typing(conversationId) {
      await realtime.send('typing', { conversationId })
    },
  }
}
