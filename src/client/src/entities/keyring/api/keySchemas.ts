import { z } from 'zod'

/** Base64url sans remplissage d'exactement `bytes` octets ; shared/crypto en vérifie ensuite la forme canonique. */
export const base64url = (bytes: number) =>
  z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${String(Math.ceil((bytes * 4) / 3))}}$`))

/**
 * ISO 8601 en UTC, à la milliseconde au plus, converti en millisecondes Unix : les structures signées portent des
 * millisecondes, et une précision plus fine ne se retrouverait pas dans la signature.
 */
export const isoMillis = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/)
  .transform((text) => Date.parse(text))
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))

const KEM = z.literal('DHKEM-X25519-HKDF-SHA256')

/** SEC-01 : réponses strictes ; tailles de PROTOCOL.md 4.2, 4.4 et 5.3, et de l'ADR 0025 (point 6). */
// L'expiration du défi n'est ni signée ni lue : toute précision ISO 8601 en UTC passe (le serveur la sert à la
// nanoseconde).
export const CHALLENGE = z.strictObject({ challenge: base64url(32), expiresAt: z.iso.datetime() })

export const CERTIFICATE = z.strictObject({
  serial: base64url(16),
  issuerKeyId: base64url(8),
  subjectId: z.uuid(),
  username: z.string().min(3).max(20),
  ikPublic: base64url(32),
  notBefore: isoMillis,
  notAfter: isoMillis,
  usage: z.number().int().min(0).max(255),
  signature: base64url(64),
})

export const SUBKEY = z.strictObject({
  ekId: base64url(16),
  kem: KEM,
  ekPublic: base64url(32),
  createdAt: isoMillis,
  expiresAt: isoMillis,
  signature: base64url(64),
})

/** ADR 0025, point 15 : trois sous-clés vivantes par certificat ; seize au plus bornent la réponse. */
export const OWN_KEYS = z.strictObject({
  certificate: CERTIFICATE,
  subkeys: z.array(SUBKEY).max(16),
})
