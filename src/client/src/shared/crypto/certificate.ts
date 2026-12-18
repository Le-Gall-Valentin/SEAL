/**
 * KEY-06 : le client vérifie le certificat reçu avant de l'enregistrer : signé par l'Autorité épinglée (KEY-11), pour
 * son compte, son identifiant et sa clé d'identité, avec l'usage et la validité de KEY-04 (5 minutes de retard
 * d'horloge tolérées, ADR 0027, point 9). C'est la seule voie qui
 * écrit un certificat dans le trousseau : aucune n'enregistre un certificat non vérifié (échec fermé).
 */
import { verifyEd25519 } from './ed25519'
import { encodeCertificate } from './identity'
import { type KeyStore, saveCertificate, type StoredCertificate } from './keystore'
import { fromBase64Url } from './base64url'
import { equalBytes } from './bytes'
import { CLOCK_SKEW_MS, KEY_ID_BYTES, SERIAL_BYTES } from './protocol'

/** KEY-04 : notAfter = notBefore + 397 jours. */
const VALIDITY_MS = 397 * 86_400_000
/** Bit 0 : signature et non-répudiation ; bit 1 : certification de sous-clés. */
const USAGE = 0b11

/** Titulaire attendu : la session et le trousseau de l'appareil, jamais la réponse elle-même. */
export interface ExpectedOwner {
  readonly userId: string
  readonly username: string
  readonly ikPublic: Uint8Array
}

export type CertificateRejection =
  | 'encoding'
  | 'authority'
  | 'serial'
  | 'issuer'
  | 'signature'
  | 'subject'
  | 'username'
  | 'key'
  | 'usage'
  | 'validity'

export class CertificateRejectedError extends Error {
  override readonly name = 'CertificateRejectedError'
  readonly reason: CertificateRejection

  constructor(reason: CertificateRejection) {
    super(`certificat refusé : ${reason}`)
    this.reason = reason
  }
}

/**
 * Certificat tel que le serveur le sert (PUT /api/v1/keys/identity, GET /api/v1/users/{id}/keys) : octets en
 * base64url, dates en millisecondes Unix (l'adaptateur réseau convertit l'ISO 8601 ; ADR 0029).
 */
export interface ServedCertificate {
  readonly serial: string
  readonly issuerKeyId: string
  readonly subjectId: string
  readonly username: string
  readonly ikPublic: string
  readonly notBefore: number
  readonly notAfter: number
  readonly usage: number
  readonly signature: string
}

/** KEY-06 : vérifie le certificat reçu, sans rien enregistrer (ADR 0029, point 3 : il s'enregistre en dernier). */
export async function verifyOwnCertificate(
  store: KeyStore,
  served: ServedCertificate,
  expected: ExpectedOwner,
  now: number,
): Promise<void> {
  await verified(store, served, expected, now)
}

/** KEY-06 : vérifie le certificat reçu, puis enregistre ses seuls champs vérifiés. */
export async function storeOwnCertificate(
  store: KeyStore,
  served: ServedCertificate,
  expected: ExpectedOwner,
  now: number,
): Promise<void> {
  await saveCertificate(store, expected.userId, await verified(store, served, expected, now))
}

/**
 * KEY-34, ADR 0061 (décision 11) : le certificat servi pour le compte, quelle que soit sa clé d'identité, est signé par
 * l'Autorité épinglée, valide maintenant, pour ce compte et ce nom ; rend ses champs vérifiés, tout écart lève
 * CertificateRejectedError.
 */
export function verifyAccountCertificate(
  store: KeyStore,
  served: ServedCertificate,
  owner: Omit<ExpectedOwner, 'ikPublic'>,
  now: number,
): Promise<StoredCertificate> {
  return accountCertificate(store, served, owner, now)
}

async function accountCertificate(
  store: KeyStore,
  served: ServedCertificate,
  owner: Omit<ExpectedOwner, 'ikPublic'>,
  now: number,
): Promise<StoredCertificate> {
  const certificate = await verifyCertificate(store, served, owner.userId, now, CLOCK_SKEW_MS)
  if (certificate.username !== owner.username) {
    throw new CertificateRejectedError('username')
  }
  return certificate
}

async function verified(
  store: KeyStore,
  served: ServedCertificate,
  expected: ExpectedOwner,
  now: number,
): Promise<StoredCertificate> {
  const certificate = await accountCertificate(store, served, expected, now)
  if (!equalBytes(certificate.ikPublic, expected.ikPublic)) {
    throw new CertificateRejectedError('key')
  }
  return certificate
}

/**
 * KEY-06, KEY-20, CDC 7.7 (étape 6) : certificat d'un compte, sans titulaire attendu au-delà de son identifiant. Signé
 * par l'Autorité épinglée (KEY-11), pour `subjectId`, avec l'usage et la validité de KEY-04 à l'instant `at`, avec
 * `toleranceMs` de retard d'horloge avant `notBefore`. Un `at` qui n'est pas un entier positif sûr est refusé
 * (`validity`), jamais ignoré (ADR 0030, point 4). Rend ses champs vérifiés ; tout écart lève CertificateRejectedError.
 */
export async function verifyCertificate(
  store: KeyStore,
  served: ServedCertificate,
  subjectId: string,
  at: number,
  toleranceMs: number,
): Promise<StoredCertificate> {
  // Échec fermé : NaN, ou une date mal convertie, rendraient fausses les deux comparaisons de validité.
  if (!Number.isSafeInteger(at) || at < 0) {
    throw new CertificateRejectedError('validity')
  }
  const certificate = decoded(served)
  const authority = await store.loadAuthority()
  if (authority === undefined) {
    throw new CertificateRejectedError('authority')
  }
  if (certificate.serial.length !== SERIAL_BYTES) {
    throw new CertificateRejectedError('serial')
  }
  const authorityDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', authority))
  if (!equalBytes(certificate.issuerKeyId, authorityDigest.subarray(0, KEY_ID_BYTES))) {
    throw new CertificateRejectedError('issuer')
  }
  if (!(await signedBy(authority, certificate))) {
    throw new CertificateRejectedError('signature')
  }
  if (certificate.subjectId !== subjectId) {
    throw new CertificateRejectedError('subject')
  }
  if (certificate.usage !== USAGE) {
    throw new CertificateRejectedError('usage')
  }
  if (
    certificate.notAfter - certificate.notBefore !== VALIDITY_MS ||
    at < certificate.notBefore - toleranceMs ||
    at >= certificate.notAfter
  ) {
    throw new CertificateRejectedError('validity')
  }
  return certificate
}

/**
 * Les neuf champs décodés une fois, en copies neuves : la vérification et l'enregistrement portent sur les mêmes
 * valeurs, et rien d'autre n'est enregistré. Un base64url non canonique est refusé ('encoding').
 */
function decoded(served: ServedCertificate): StoredCertificate {
  // Une réponse hostile peut servir une date en chaîne (décimale ou hexadécimale) : elle n'est jamais convertie.
  if (
    !Number.isSafeInteger(served.notBefore) ||
    !Number.isSafeInteger(served.notAfter) ||
    !Number.isInteger(served.usage)
  ) {
    throw new CertificateRejectedError('encoding')
  }
  try {
    return {
      serial: fromBase64Url(served.serial),
      issuerKeyId: fromBase64Url(served.issuerKeyId),
      subjectId: served.subjectId,
      username: served.username,
      ikPublic: fromBase64Url(served.ikPublic),
      notBefore: served.notBefore,
      notAfter: served.notAfter,
      usage: served.usage,
      signature: fromBase64Url(served.signature),
    }
  } catch {
    throw new CertificateRejectedError('encoding')
  }
}

/** Des champs impossibles à encoder ne peuvent pas avoir été signés : ils valent une signature fausse. */
async function signedBy(authority: Uint8Array, received: StoredCertificate): Promise<boolean> {
  let encoded: Uint8Array
  try {
    encoded = encodeCertificate(received)
  } catch {
    return false
  }
  return verifyEd25519(authority, encoded, received.signature)
}
