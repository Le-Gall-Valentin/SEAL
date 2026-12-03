import { z } from 'zod'
import { isoMillis } from '@/entities/keyring/@x/authority'
import { request } from '@/shared/api'
import type { IAuthorityApi } from './IAuthorityApi'

/**
 * SEC-01 : réponse stricte. Clé de 32 octets (43 caractères base64url), keyId de 8 (11 caractères), empreinte SHA-256
 * en hexadécimal majuscule ; leur cohérence est vérifiée par shared/crypto avant tout épinglage (ADR 0027, point 5).
 */
const AUTHORITY = z.strictObject({
  publicKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  keyId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  fingerprint: z.string().regex(/^[0-9A-F]{64}$/),
})

/**
 * KEY-13, SEC-01 : liste stricte. Numéros de série de 16 octets (22 caractères), motif sur un octet, signature de 64
 * octets (86 caractères) ; dates ramenées en millisecondes, celles de la structure signée (ADR 0049).
 */
const REVOCATION_LIST = z.strictObject({
  issuedAt: isoMillis,
  nextUpdate: isoMillis,
  revoked: z.array(
    z.strictObject({
      serial: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
      revokedAt: isoMillis,
      reason: z.int().min(0).max(255),
    }),
  ),
  signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
})

/** Adaptateur HTTP du port IAuthorityApi. */
export const authorityApi: IAuthorityApi = {
  fetchAuthority: (signal) => request('/api/v1/pki/ca', AUTHORITY, signal ? { signal } : {}),
  fetchRevocationList: (signal) =>
    request('/api/v1/pki/crl', REVOCATION_LIST, signal ? { signal } : {}),
}
