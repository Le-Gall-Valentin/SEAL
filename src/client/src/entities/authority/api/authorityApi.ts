import { z } from 'zod'
import { base64url, isoMillis, request } from '@/shared/api'
import { ApiError } from '@/shared/lib'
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

/** KEY-15, SEC-01 : taille entière positive ou nulle, comme u64 dans la tête signée. */
const size = z.int().min(0).max(Number.MAX_SAFE_INTEGER)

/** KEY-15, SEC-01 : hachés SHA-256 de 32 octets ; un chemin compte au plus 64 nœuds (arbre de 2^64 feuilles). */
const hashes = z.array(base64url(32)).max(64)

/** KEY-15, SEC-01 : tête stricte, date ramenée en millisecondes, celle de la structure signée (ADR 0059). */
export const TREE_HEAD = z.strictObject({
  treeSize: size,
  rootHash: base64url(32),
  timestamp: isoMillis,
  signature: base64url(64),
})

export const INCLUSION = z.strictObject({ leafIndex: size, treeSize: size, path: hashes })

/** KEY-15 : une preuve de cohérence compte au plus deux nœuds par niveau de l'arbre. */
export const CONSISTENCY = z.strictObject({ proof: z.array(base64url(32)).max(128) })

const options = (signal?: AbortSignal) => (signal ? { signal } : {})

/** Adaptateur HTTP du port IAuthorityApi. */
export const authorityApi: IAuthorityApi = {
  fetchAuthority: (signal) => request('/api/v1/pki/ca', AUTHORITY, options(signal)),
  fetchRevocationList: (signal) => request('/api/v1/pki/crl', REVOCATION_LIST, options(signal)),
  fetchTreeHead: (signal) => request('/api/v1/pki/log/sth', TREE_HEAD, options(signal)),
  async fetchInclusion(serial, treeSize, signal) {
    const query = new URLSearchParams({ serial, treeSize: String(treeSize) })
    try {
      return await request(
        `/api/v1/pki/log/inclusion?${query.toString()}`,
        INCLUSION,
        options(signal),
      )
    } catch (error) {
      // KEY-15 : 404 NOT_FOUND, le certificat n'est pas dans cet arbre ; toute autre erreur remonte (A10).
      if (error instanceof ApiError && error.status === 404 && error.code === 'NOT_FOUND') {
        return undefined
      }
      throw error
    }
  },
  async fetchConsistency(from, to, signal) {
    const query = new URLSearchParams({ from: String(from), to: String(to) })
    return (
      await request(`/api/v1/pki/log/consistency?${query.toString()}`, CONSISTENCY, options(signal))
    ).proof
  },
}
