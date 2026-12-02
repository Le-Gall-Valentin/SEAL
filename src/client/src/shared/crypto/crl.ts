import { bytes, concat, list, struct, u64, u8 } from './canonical'

/** KEY-13 : un certificat révoqué, avec le motif de X.509 (RFC 5280, CRLReason). */
export interface RevokedEntry {
  readonly serial: Uint8Array
  readonly revokedAt: number
  readonly reason: number
}

/** KEY-13 : champs de la liste de révocation signée par l'Autorité (PROTOCOL.md section 9, ADR 0049). */
export interface CrlFields {
  readonly issuedAt: number
  readonly nextUpdate: number
  readonly revoked: readonly RevokedEntry[]
}

/**
 * Octets signés : `struct("SEAL-crl-v1", u64(issuedAt), u64(nextUpdate), list(revoked))`, chaque entrée valant
 * `bytes(serial) || u64(revokedAt) || u8(reason)`, triées par octets du numéro de série : l'ordre reçu ne compte pas.
 */
export function encodeCrl(fields: CrlFields): Uint8Array<ArrayBuffer> {
  const sorted = [...fields.revoked].sort((left, right) => compareBytes(left.serial, right.serial))
  return struct(
    'SEAL-crl-v1',
    u64(fields.issuedAt),
    u64(fields.nextUpdate),
    list((entry) => concat(bytes(entry.serial), u64(entry.revokedAt), u8(entry.reason)), sorted),
  )
}

/** Ordre des octets, non signé, puis longueur. */
function compareBytes(left: Uint8Array, right: Uint8Array): number {
  const length = Math.min(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0)
    if (difference !== 0) {
      return difference
    }
  }
  return left.length - right.length
}
