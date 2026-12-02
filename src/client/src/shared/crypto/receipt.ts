import { bytes, struct, u64, u8, uuid } from './canonical'

/** NR-04 : 1 DELIVERED (déchiffré et vérifié), 2 READ (affiché). */
export type ReceiptKind = 1 | 2

/** NR-04 : champs de l'accusé signé par l'IK du destinataire (CDC 9, PROTOCOL.md section 10, ADR 0049). */
export interface ReceiptFields {
  readonly kind: ReceiptKind
  readonly messageId: string
  readonly conversationId: string
  readonly recipientId: string
  readonly recipientCertSerial: Uint8Array
  /** SHA-256 du `SignedPayload` déchiffré. */
  readonly payloadHash: Uint8Array
  readonly at: number
}

/**
 * Octets signés : `struct("SEAL-receipt-v1", u8(kind), uuid(messageId), uuid(conversationId), uuid(recipientId),
 * bytes(recipientCertSerial), bytes(payloadHash), u64(at))`.
 */
export function encodeReceipt(fields: ReceiptFields): Uint8Array<ArrayBuffer> {
  return struct(
    'SEAL-receipt-v1',
    u8(fields.kind),
    uuid(fields.messageId),
    uuid(fields.conversationId),
    uuid(fields.recipientId),
    bytes(fields.recipientCertSerial),
    bytes(fields.payloadHash),
    u64(fields.at),
  )
}
