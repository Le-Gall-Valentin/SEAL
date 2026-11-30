import { z } from 'zod'
import type { IRealtimeApi } from '@/entities/session'

/** MSG-27, ADR 0046 : l'accusé `msg.ack`, strict ; la date passe en millisecondes. */
const ACK = z.strictObject({
  messageId: z.uuid(),
  serverSeq: z.int().min(1),
  serverReceivedAt: z.iso.datetime().transform((text) => Date.parse(text)),
})

/** Accusé `msg.ack` (MSG-27), la date en millisecondes. */
export type SendAck = z.infer<typeof ACK>

/** Port de la tranche send-message : `msg.send` sur la connexion temps réel, puis son accusé. */
export interface ISendMessageApi {
  /** `envelope` : l'enveloppe scellée, objet JSON (CDC 7.3). */
  transmit(envelope: object, senderSeq: number): Promise<SendAck>
}

export function createSendMessageApi(realtime: IRealtimeApi): ISendMessageApi {
  return {
    async transmit(envelope, senderSeq) {
      const reply = await realtime.send('msg.send', {
        envelope: z.record(z.string(), z.json()).parse(JSON.parse(JSON.stringify(envelope))),
        senderSeq,
      })
      return ACK.parse(reply)
    },
  }
}
