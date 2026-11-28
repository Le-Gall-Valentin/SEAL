import { fromBase64Url } from './base64url'
import { bytes, concat, list, struct, text, u8, uuid } from './canonical'
import { compareUuids, type EnvelopeWire, type WrapWire } from './messageFormat'

/**
 * CDC 9, ADR 0046 (point 2) : empreinte de l'enveloppe visible, que le serveur stocke avec le message et que le jeton
 * d'horodatage reprendra au lot 5.
 *
 * `SHA-256(struct("SEAL-env-v1", u8(v), text(suite), uuid(messageId), uuid(conversationId), uuid(senderId),
 * bytes(senderCertSerial), bytes(nonce), bytes(ciphertext), list(wrap, wraps triées par recipientId)))`, où
 * `wrap = uuid(recipientId) || bytes(ekId) || bytes(enc) || bytes(wrappedCek)`.
 */
export async function envelopeHash(envelope: EnvelopeWire): Promise<Uint8Array<ArrayBuffer>> {
  const sorted = [...envelope.wraps].sort((left, right) =>
    compareUuids(left.recipientId, right.recipientId),
  )
  const encoded = struct(
    'SEAL-env-v1',
    u8(envelope.v),
    text(envelope.suite),
    uuid(envelope.messageId),
    uuid(envelope.conversationId),
    uuid(envelope.senderId),
    bytes(fromBase64Url(envelope.senderCertSerial)),
    bytes(fromBase64Url(envelope.nonce)),
    bytes(fromBase64Url(envelope.ciphertext)),
    list(encodeWrap, sorted),
  )
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoded))
}

function encodeWrap(wrap: WrapWire): Uint8Array<ArrayBuffer> {
  return concat(
    uuid(wrap.recipientId),
    bytes(fromBase64Url(wrap.ekId)),
    bytes(fromBase64Url(wrap.enc)),
    bytes(fromBase64Url(wrap.wrappedCek)),
  )
}
