import { fromBase64Url } from './base64url'
import { equalBytes } from './bytes'
import { bytes, struct, u64, uuid } from './canonical'
import { verifyEd25519 } from './ed25519'
import { envelopeHash } from './envelopeHash'
import type { EnvelopeWire } from './messageFormat'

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

/**
 * NR-03 : jeton tel que le serveur le sert (`msg.ack`, `msg.new`, historique), dates remises en millisecondes, octets en
 * base64url (ADR 0049).
 */
export interface ServedTimestampToken {
  readonly messageId: string
  readonly conversationId: string
  readonly senderId: string
  readonly envelopeHash: string
  readonly serverReceivedAt: number
  readonly serverSeq: number
  readonly signature: string
}

/** Ce que le jeton doit attester : l'enveloppe reçue, son rang et son heure d'arrivée. */
export interface TimestampExpectation {
  readonly envelope: EnvelopeWire
  readonly serverReceivedAt: number
  readonly serverSeq: number
}

/**
 * NR-03, ADR 0049 (décision 4) : vrai si l'Autorité épinglée a signé ce jeton, et si ses champs sont ceux du message,
 * `envelopeHash` recalculé sur l'enveloppe reçue. Une entrée d'un attaquant donne faux, jamais une exception.
 */
export async function verifyTimestampToken(
  token: ServedTimestampToken,
  authority: Uint8Array,
  expected: TimestampExpectation,
): Promise<boolean> {
  const { envelope } = expected
  if (
    token.messageId !== envelope.messageId ||
    token.conversationId !== envelope.conversationId ||
    token.senderId !== envelope.senderId ||
    token.serverSeq !== expected.serverSeq ||
    token.serverReceivedAt !== expected.serverReceivedAt
  ) {
    return false
  }
  try {
    const signedHash = fromBase64Url(token.envelopeHash)
    if (!equalBytes(signedHash, await envelopeHash(envelope))) {
      return false
    }
    const encoded = encodeTimestampToken({ ...token, envelopeHash: signedHash })
    return await verifyEd25519(authority, encoded, fromBase64Url(token.signature))
  } catch {
    return false
  }
}
