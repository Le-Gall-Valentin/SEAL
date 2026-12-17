/** KEY-53, ADR 0059 (décision 5) : préfixe et version du texte d'un QR d'empreinte. */
const PREFIX = 'SEAL-fpr-v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const HEX64 = /^[0-9a-f]{64}$/

/** Ce que porte un QR d'empreinte : le compte et l'empreinte de sa clé d'identité (PROTOCOL.md 4.6), en majuscules. */
export interface FingerprintQr {
  readonly userId: string
  readonly fingerprint: string
}

/** KEY-53 : `SEAL-fpr-v1:<userId>:<empreinte>`, l'identifiant et les 64 chiffres en minuscules. */
export function fingerprintQrPayload(userId: string, fingerprint: string): string {
  return `${PREFIX}:${userId.toLowerCase()}:${fingerprint.toLowerCase()}`
}

/**
 * KEY-53 : le texte d'un QR lu, ou `null` pour tout autre texte (autre préfixe ou version, casse, espace, longueur) :
 * jamais de lecture partielle. L'empreinte rendue suit `useFingerprint`, en majuscules.
 */
export function parseFingerprintQr(text: string): FingerprintQr | null {
  const parts = text.split(':')
  if (parts.length !== 3) {
    return null
  }
  const [prefix, userId, fingerprint] = parts
  if (prefix !== PREFIX || userId === undefined || fingerprint === undefined) {
    return null
  }
  if (!UUID.test(userId) || !HEX64.test(fingerprint)) {
    return null
  }
  return { userId, fingerprint: fingerprint.toUpperCase() }
}
