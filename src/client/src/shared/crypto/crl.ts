import { fromBase64Url, toBase64Url } from './base64url'
import { bytes, concat, list, struct, u64, u8 } from './canonical'
import { verifyEd25519 } from './ed25519'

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

/** KEY-13 : liste telle que le serveur la sert, dates remises en millisecondes, octets en base64url (ADR 0049). */
export interface ServedCrl {
  readonly issuedAt: number
  readonly nextUpdate: number
  readonly revoked: readonly {
    readonly serial: string
    readonly revokedAt: number
    readonly reason: number
  }[]
  readonly signature: string
}

/** KEY-13 : liste vérifiée ; `revokedAt` rend la date de révocation d'un numéro de série (base64url), s'il y figure. */
export interface VerifiedCrl {
  readonly issuedAt: number
  readonly nextUpdate: number
  revokedAt(serial: string): number | undefined
}

/**
 * KEY-13, ADR 0049 (décision 8) : la liste, si l'Autorité épinglée l'a signée ; sinon `undefined`. Une entrée d'un
 * attaquant donne `undefined`, jamais une exception.
 */
export async function verifyCrl(
  served: ServedCrl,
  authority: Uint8Array,
): Promise<VerifiedCrl | undefined> {
  try {
    const revoked = served.revoked.map((entry) => ({
      ...entry,
      serial: fromBase64Url(entry.serial),
    }))
    const encoded = encodeCrl({ ...served, revoked })
    if (!(await verifyEd25519(authority, encoded, fromBase64Url(served.signature)))) {
      return undefined
    }
    const dates = new Map<string, number>()
    for (const entry of revoked) {
      const key = toBase64Url(entry.serial)
      dates.set(key, Math.min(dates.get(key) ?? entry.revokedAt, entry.revokedAt))
    }
    return {
      issuedAt: served.issuedAt,
      nextUpdate: served.nextUpdate,
      revokedAt: (serial) => dates.get(serial),
    }
  } catch {
    return undefined
  }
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
