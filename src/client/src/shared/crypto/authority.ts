/**
 * KEY-11 : le client épingle la clé de l'Autorité au premier usage et bloque l'application si elle change. La réponse
 * de GET /api/v1/pki/ca n'est crue que cohérente : clé de 32 octets ni d'ordre faible ni non canonique, keyId et
 * empreinte qui en dérivent (PROTOCOL.md 4.1). Une réponse incohérente n'est jamais épinglée (ADR 0027, point 5).
 */
import { fromBase64Url } from './base64url'
import { isWeakOrNonCanonical } from './ed25519'
import { type KeyStore, pinAuthority } from './keystore'
import { equalBytes, upperHex } from './bytes'
import { ED25519_PUBLIC_KEY_BYTES, KEY_ID_BYTES } from './protocol'

/** Réponse de GET /api/v1/pki/ca, telle que servie : octets en base64url, empreinte en hexadécimal majuscule. */
export interface ServedAuthority {
  readonly publicKey: string
  readonly keyId: string
  readonly fingerprint: string
}

/** pinned : épinglée à l'instant ; unchanged : la même ; changed et invalid : l'application se bloque. */
export type AuthorityCheck = 'pinned' | 'unchanged' | 'changed' | 'invalid'

export async function checkAuthority(
  store: KeyStore,
  served: ServedAuthority,
): Promise<AuthorityCheck> {
  const publicKey = await coherentKey(served)
  if (publicKey === undefined) {
    return 'invalid'
  }
  const pinned = await store.loadAuthority()
  if (pinned !== undefined) {
    return equalBytes(pinned, publicKey) ? 'unchanged' : 'changed'
  }
  // Un autre onglet a pu épingler entre la lecture et l'écriture : la clé rendue est celle qui reste.
  const kept = await pinAuthority(store, publicKey)
  return equalBytes(kept, publicKey) ? 'pinned' : 'changed'
}

/**
 * KEY-10, ADR 0054 (décision 4) : l'empreinte de la clé de l'Autorité, SHA-256 de sa clé publique brute en 64 chiffres
 * hexadécimaux majuscules (PROTOCOL.md 4.1), pour la ligne « Autorité SEAL » des Paramètres.
 */
export async function authorityFingerprint(publicKey: Uint8Array): Promise<string> {
  if (publicKey.length !== ED25519_PUBLIC_KEY_BYTES) {
    throw new TypeError('KEY-10 : clé de l’Autorité de taille invalide')
  }
  return upperHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(publicKey))))
}

async function coherentKey(served: ServedAuthority): Promise<Uint8Array<ArrayBuffer> | undefined> {
  let publicKey: Uint8Array<ArrayBuffer>
  let keyId: Uint8Array<ArrayBuffer>
  try {
    publicKey = fromBase64Url(served.publicKey)
    keyId = fromBase64Url(served.keyId)
  } catch {
    return undefined
  }
  if (publicKey.length !== ED25519_PUBLIC_KEY_BYTES || isWeakOrNonCanonical(publicKey)) {
    return undefined
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey))
  if (
    !equalBytes(digest.subarray(0, KEY_ID_BYTES), keyId) ||
    upperHex(digest) !== served.fingerprint
  ) {
    return undefined
  }
  return publicKey
}
