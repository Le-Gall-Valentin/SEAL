import { z } from 'zod'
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
 * NR-03 : jeton tel que le serveur le sert (`msg.ack`, `msg.new`, historique), heure en ISO 8601 (milliseconde au plus),
 * octets en base64url (ADR 0049). Les couches de transport le gardent opaque, comme l'enveloppe : il est lu ici,
 * strictement.
 */
const SERVED_TOKEN = z.strictObject({
  messageId: z.string(),
  conversationId: z.string(),
  senderId: z.string(),
  envelopeHash: z.string(),
  // Java omet la fraction nulle (`…:00Z`) ; jamais plus fin que la milliseconde, celle du jeton signé.
  serverReceivedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/),
  serverSeq: z.int().min(1),
  signature: z.string(),
})

/** Ce que le jeton doit attester : l'enveloppe reçue, son rang et son heure d'arrivée (en millisecondes). */
export interface TimestampExpectation {
  readonly envelope: unknown
  readonly serverReceivedAt: number
  readonly serverSeq: number
}

/** NR-06 : un jeton servi et lu, heure en millisecondes, octets toujours en base64url. */
export type ParsedTimestampToken = Omit<z.infer<typeof SERVED_TOKEN>, 'serverReceivedAt'> & {
  readonly serverReceivedAt: number
}

/** NR-06 : le jeton servi, lu strictement, heure remise en millisecondes ; mal formé, `undefined`. */
export function parseServedToken(served: unknown): ParsedTimestampToken | undefined {
  const parsed = SERVED_TOKEN.safeParse(served)
  if (!parsed.success) {
    return undefined
  }
  return { ...parsed.data, serverReceivedAt: Date.parse(parsed.data.serverReceivedAt) }
}

/**
 * NR-03, ADR 0049 (décision 4) : vrai si l'Autorité épinglée a signé ce jeton, et si ses champs sont ceux du message,
 * `envelopeHash` recalculé sur l'enveloppe reçue. Un jeton absent ou mal formé, ou toute entrée d'un attaquant, donne
 * faux, jamais une exception.
 */
export async function verifyTimestampToken(
  served: unknown,
  authority: Uint8Array,
  expected: TimestampExpectation,
): Promise<boolean> {
  const parsed = SERVED_TOKEN.safeParse(served)
  if (!parsed.success) {
    return false
  }
  const token = parsed.data
  const envelope = expected.envelope as EnvelopeWire
  const serverReceivedAt = Date.parse(token.serverReceivedAt)
  if (
    typeof expected.envelope !== 'object' ||
    expected.envelope === null ||
    token.messageId !== envelope.messageId ||
    token.conversationId !== envelope.conversationId ||
    token.senderId !== envelope.senderId ||
    token.serverSeq !== expected.serverSeq ||
    serverReceivedAt !== expected.serverReceivedAt
  ) {
    return false
  }
  try {
    const signedHash = fromBase64Url(token.envelopeHash)
    if (!equalBytes(signedHash, await envelopeHash(envelope))) {
      return false
    }
    const encoded = encodeTimestampToken({ ...token, serverReceivedAt, envelopeHash: signedHash })
    return await verifyEd25519(authority, encoded, fromBase64Url(token.signature))
  } catch {
    return false
  }
}
