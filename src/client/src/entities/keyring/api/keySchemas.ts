import { z } from 'zod'
import { base64url, isoMillis } from '@/shared/api'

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

const SUBKEY_FIELDS = {
  ekId: base64url(16),
  createdAt: isoMillis,
  expiresAt: isoMillis,
  signature: base64url(64),
}

/** MSG-50, ADR 0060 : la taille de la clé publique suit le KEM, 32 octets en X25519 et 1 216 en X-Wing. */
export const SUBKEY = z.discriminatedUnion('kem', [
  z.strictObject({
    ...SUBKEY_FIELDS,
    kem: z.literal('DHKEM-X25519-HKDF-SHA256'),
    ekPublic: base64url(32),
  }),
  z.strictObject({ ...SUBKEY_FIELDS, kem: z.literal('X-WING'), ekPublic: base64url(1216) }),
])

/** ADR 0025, point 15 : trois sous-clés vivantes par certificat ; seize au plus bornent la réponse. */
export const OWN_KEYS = z.strictObject({
  certificate: CERTIFICATE,
  subkeys: z.array(SUBKEY).max(16),
})
