import { upperHex } from './bytes'
import { bytes, struct } from './canonical'
import { ED25519_PUBLIC_KEY_BYTES } from './protocol'

/** KEY-52 : une clé d'identité hors de 32 octets n'a pas d'empreinte. */
export class FingerprintError extends Error {
  override readonly name = 'FingerprintError'
}

/**
 * KEY-52, PROTOCOL.md 4.6 : `SHA-256(struct("SEAL-fpr-v1", bytes(ikPublic)))`, en 64 caractères hexadécimaux
 * majuscules, comme le serveur (`Fingerprints.of`) et le générateur. Le motif se calcule ensuite dans
 * `entities/key`.
 */
export async function identityFingerprint(ikPublic: Uint8Array): Promise<string> {
  if (ikPublic.length !== ED25519_PUBLIC_KEY_BYTES) {
    throw new FingerprintError('clé d’identité de 32 octets attendue')
  }
  const encoded = struct('SEAL-fpr-v1', bytes(ikPublic))
  return upperHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoded)))
}
