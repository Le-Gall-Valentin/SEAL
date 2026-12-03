import type { IRealtimeApi } from '@/entities/session'

/** NR-04 : un accusé signé à envoyer, date en millisecondes, octets en base64url (PROTOCOL.md 10.2). */
export interface OutgoingReceipt {
  readonly kind: 1 | 2
  readonly messageId: string
  readonly conversationId: string
  readonly recipientId: string
  readonly recipientCertSerial: string
  readonly payloadHash: string
  readonly at: number
  readonly signature: string
}

/** Port de la tranche send-receipts : `receipt.send` sur la connexion temps réel, puis son `ack`. */
export interface ISendReceiptsApi {
  /** Un lot de 1 à 50 accusés (ADR 0049, décision 10) ; échoue sur `error` ou sans connexion. */
  send(receipts: readonly OutgoingReceipt[]): Promise<void>
}

export function createSendReceiptsApi(realtime: IRealtimeApi): ISendReceiptsApi {
  return {
    async send(receipts) {
      await realtime.send(
        'receipt.send',
        {
          // Le destinataire est le compte de la session : recipientId, signé, ne circule pas (ADR 0049).
          receipts: receipts.map((receipt) => ({
            kind: receipt.kind,
            messageId: receipt.messageId,
            conversationId: receipt.conversationId,
            recipientCertSerial: receipt.recipientCertSerial,
            payloadHash: receipt.payloadHash,
            at: new Date(receipt.at).toISOString(),
            signature: receipt.signature,
          })),
        },
        'ack',
      )
    },
  }
}
