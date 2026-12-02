import { bytes, struct, u64, uuid } from './canonical'

/**
 * NR-03 : champs du jeton d'horodatage signé par l'Autorité (CDC 9, PROTOCOL.md section 8, ADR 0049). Dates en
 * millisecondes Unix, comme dans la structure signée.
 */
export interface TimestampTokenFields {
  readonly messageId: string
  readonly conversationId: string
  readonly senderId: string
  readonly envelopeHash: Uint8Array
  readonly serverReceivedAt: number
  readonly serverSeq: number
}

/**
 * Octets signés : `struct("SEAL-tsa-v1", uuid(messageId), uuid(conversationId), uuid(senderId), bytes(envelopeHash),
 * u64(serverReceivedAt), u64(serverSeq))`.
 */
export function encodeTimestampToken(fields: TimestampTokenFields): Uint8Array<ArrayBuffer> {
  return struct(
    'SEAL-tsa-v1',
    uuid(fields.messageId),
    uuid(fields.conversationId),
    uuid(fields.senderId),
    bytes(fields.envelopeHash),
    u64(fields.serverReceivedAt),
    u64(fields.serverSeq),
  )
}
