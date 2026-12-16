import { z } from 'zod'
import { base64url, request, requestNoContent } from '@/shared/api'
import { ApiError } from '@/shared/lib'
import type { IKeysApi, SubkeyBody } from './IKeysApi'
import { CERTIFICATE, CHALLENGE, OWN_KEYS } from './keySchemas'

/**
 * ADR 0025, point 6 : blob de 16 octets à 32 Kio. ADR 0054 (décision 3) : date de la clé de récupération, que le serveur
 * sert à la microseconde ; seules les millisecondes en sont gardées.
 */
export const VAULT = z.strictObject({
  vaultVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  salt: base64url(32),
  nonceK: base64url(12),
  wrappedVdk: base64url(48),
  nonceB: base64url(12),
  blob: z
    .string()
    .min(22)
    .max(43_691)
    .regex(/^[A-Za-z0-9_-]+$/),
  recoveryKeyCreatedAt: z.iso
    .datetime()
    .transform((text) => Date.parse(text))
    .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
})

/** Rend `undefined` pour l'erreur attendue (404 KEY_NOT_FOUND) ; toute autre erreur remonte telle quelle. */
async function unlessNotFound<T>(pending: Promise<T>): Promise<T | undefined> {
  try {
    return await pending
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'KEY_NOT_FOUND') {
      return undefined
    }
    throw error
  }
}

/** KEY-32, KEY-34 : 409 VAULT_VERSION_CONFLICT, le coffre ne suit pas la version enregistrée. */
function isVaultConflict(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status === 409 && error.code === 'VAULT_VERSION_CONFLICT'
  )
}

function subkeyBody(binding: SubkeyBody) {
  return {
    certSerial: binding.certSerial,
    ekId: binding.ekId,
    kem: binding.kem,
    ekPublic: binding.ekPublic,
    createdAt: new Date(binding.createdAt).toISOString(),
    expiresAt: new Date(binding.expiresAt).toISOString(),
    signature: binding.signature,
  }
}

/** Adaptateur HTTP du port IKeysApi (CDC 14.3 ; ADR 0025, point 5 ; ADR 0029, point 4). */
export const keysApi: IKeysApi = {
  async createChallenge() {
    return (await request('/api/v1/keys/challenge', CHALLENGE, { method: 'POST' })).challenge
  },
  publishIdentity: (proof) =>
    request('/api/v1/keys/identity', CERTIFICATE, { method: 'PUT', body: proof }),
  async resetIdentity(body) {
    try {
      return await request('/api/v1/keys/identity/reset', CERTIFICATE, { method: 'POST', body })
    } catch (error) {
      if (isVaultConflict(error)) {
        return 'conflict'
      }
      throw error
    }
  },
  publishSubkey: (binding) =>
    requestNoContent('/api/v1/keys/subkeys', { method: 'POST', body: subkeyBody(binding) }),
  readVault: () => unlessNotFound(request('/api/v1/keys/vault', VAULT)),
  async saveVault(vault) {
    try {
      await requestNoContent('/api/v1/keys/vault', { method: 'PUT', body: vault })
      return 'saved'
    } catch (error) {
      if (isVaultConflict(error)) {
        return 'conflict'
      }
      throw error
    }
  },
  async regenerateRecoveryKey(vault) {
    try {
      await requestNoContent('/api/v1/keys/vault/recovery', { method: 'PUT', body: vault })
      return 'saved'
    } catch (error) {
      if (isVaultConflict(error)) {
        return 'conflict'
      }
      throw error
    }
  },
  readOwnKeys: (userId) =>
    unlessNotFound(request(`/api/v1/users/${encodeURIComponent(userId)}/keys`, OWN_KEYS)),
}
