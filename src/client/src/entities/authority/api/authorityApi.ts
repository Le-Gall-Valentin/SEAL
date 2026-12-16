import { z } from 'zod'
import { base64url, isoMillis, request } from '@/shared/api'
import type { IAuthorityApi } from './IAuthorityApi'

/**
 * SEC-01 : réponse stricte. Clé de 32 octets (43 caractères base64url), keyId de 8 (11 caractères), empreinte SHA-256
 * en hexadécimal majuscule ; leur cohérence est vérifiée par shared/crypto avant tout épinglage (ADR 0027, point 5).
 */
export const AUTHORITY = z.strictObject({
  publicKey: base64url(32),
  keyId: base64url(8),
  fingerprint: z.string().regex(/^[0-9A-F]{64}$/),
})

/**
 * KEY-13, SEC-01 : liste stricte. Numéros de série de 16 octets (22 caractères), motif sur un octet, signature de 64
 * octets (86 caractères) ; dates ramenées en millisecondes, celles de la structure signée (ADR 0049).
 */
export const REVOCATION_LIST = z.strictObject({
  issuedAt: isoMillis,
  nextUpdate: isoMillis,
  revoked: z.array(
    z.strictObject({
      serial: base64url(16),
      revokedAt: isoMillis,
      reason: z.int().min(0).max(255),
    }),
  ),
  signature: base64url(64),
})

/** Adaptateur HTTP du port IAuthorityApi. */
export const authorityApi: IAuthorityApi = {
  fetchAuthority: (signal) => request('/api/v1/pki/ca', AUTHORITY, signal ? { signal } : {}),
  fetchRevocationList: (signal) =>
    request('/api/v1/pki/crl', REVOCATION_LIST, signal ? { signal } : {}),
}
