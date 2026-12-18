import { Base64UrlError, fromBase64Url } from './base64url'
import { bytes, CanonicalEncodingError, concat, list, struct, text, u8, uuid } from './canonical'
import {
  compareUuids,
  knownSuite,
  MessageFormatError,
  type EnvelopeWire,
  type WrapWire,
} from './messageFormat'

/**
 * CDC 9, ADR 0046 (point 2) : empreinte de l'enveloppe visible, que le serveur stocke avec le message et que le jeton
 * d'horodatage reprendra au lot 5.
 *
 * `SHA-256(struct("SEAL-env-v1", u8(v), text(suite), uuid(messageId), uuid(conversationId), uuid(senderId),
 * bytes(senderCertSerial), bytes(nonce), bytes(ciphertext), list(wrap, wraps triées par recipientId)))`, où
 * `wrap = uuid(recipientId) || bytes(ekId) || bytes(enc) || bytes(wrappedCek)`.
 *
 * Échec fermé : une enveloppe hors du format v1 (version, suite, destinataire en double, champ mal encodé) lève
 * MessageFormatError, sans empreinte.
 */
export async function envelopeHash(envelope: EnvelopeWire): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encodeVisible(envelope)))
}

function encodeVisible(envelope: EnvelopeWire): Uint8Array<ArrayBuffer> {
  if (envelope.v !== 1 || knownSuite(envelope.suite) === undefined) {
    throw new MessageFormatError('enveloppe : seule la version 1 et ses suites existent')
  }
  try {
    return encodeChecked(envelope)
  } catch (error) {
    if (error instanceof CanonicalEncodingError || error instanceof Base64UrlError) {
      throw new MessageFormatError(error.message, { cause: error })
    }
    throw error
  }
}

function encodeChecked(envelope: EnvelopeWire): Uint8Array<ArrayBuffer> {
  const sorted = [...envelope.wraps].sort((left, right) =>
    compareUuids(left.recipientId, right.recipientId),
  )
  const ids = sorted.map((wrap) => wrap.recipientId)
  if (ids.some((id, i) => i > 0 && compareUuids(ids[i - 1] ?? id, id) === 0)) {
    throw new MessageFormatError('enveloppe : un destinataire apparaît deux fois')
  }
  return struct(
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
}

function encodeWrap(wrap: WrapWire): Uint8Array<ArrayBuffer> {
  return concat(
    uuid(wrap.recipientId),
    bytes(fromBase64Url(wrap.ekId)),
    bytes(fromBase64Url(wrap.enc)),
    bytes(fromBase64Url(wrap.wrappedCek)),
  )
}
