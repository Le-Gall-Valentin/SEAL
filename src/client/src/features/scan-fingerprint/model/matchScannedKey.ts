import { parseFingerprintQr } from '@/entities/key'

/** Le contact dont on lit le QR : son compte, l'empreinte affichée pour lui, son prénom. */
export interface ScannedContact {
  readonly userId: string
  readonly fingerprint: string
  readonly firstName: string
}

/** Ce qu'une lecture apprend face au contact ouvert (ADR 0059, décisions 5 et 6). */
export type ScanMatch = 'match' | 'mismatch' | 'other_account' | 'invalid'

/**
 * KEY-53 : un QR lu face au contact attendu. `match` seulement si le compte et les 64 chiffres sont les siens ; le QR
 * valide d'un autre compte ne vérifie rien (`other_account`) ; un texte qui n'est pas une empreinte SEAL est `invalid`.
 */
export function matchScannedKey(
  text: string,
  expected: Pick<ScannedContact, 'userId' | 'fingerprint'>,
): ScanMatch {
  const scanned = parseFingerprintQr(text)
  if (scanned === null) {
    return 'invalid'
  }
  if (scanned.userId !== expected.userId.toLowerCase()) {
    return 'other_account'
  }
  return scanned.fingerprint === expected.fingerprint.toUpperCase() ? 'match' : 'mismatch'
}
