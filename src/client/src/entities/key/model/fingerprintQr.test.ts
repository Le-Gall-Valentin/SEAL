import { describe, expect, it } from 'vitest'
import { fingerprintQrPayload, parseFingerprintQr } from './fingerprintQr'

const USER = '0193a1c2-7d4e-7a10-9b3c-5e6f7a8b9c0d'
const FINGERPRINT = '29E9C1694564624662CCEA21BAE28389594171A501E7BE963EE4D56DFE10C210'
const PAYLOAD = `SEAL-fpr-v1:${USER}:${FINGERPRINT.toLowerCase()}`

describe('entities/key : QR de l’empreinte (KEY-53, ADR 0059)', () => {
  it('KEY-53 : « SEAL-fpr-v1:<userId>:<empreinte> », identifiant et empreinte en minuscules', () => {
    expect(fingerprintQrPayload(USER.toUpperCase(), FINGERPRINT)).toBe(PAYLOAD)
  })

  it('KEY-53 : un QR bien formé rend le compte et l’empreinte, en majuscules comme useFingerprint', () => {
    expect(parseFingerprintQr(PAYLOAD)).toEqual({ userId: USER, fingerprint: FINGERPRINT })
    expect(parseFingerprintQr(fingerprintQrPayload(USER, FINGERPRINT))).toEqual({
      userId: USER,
      fingerprint: FINGERPRINT,
    })
  })

  it('KEY-53 : tout autre texte est refusé, sans vérification partielle', () => {
    for (const text of [
      '',
      'https://exemple.ca',
      PAYLOAD.replace('v1', 'v2'),
      PAYLOAD.toUpperCase(),
      PAYLOAD.slice(0, -1),
      `${PAYLOAD}0`,
      `${PAYLOAD} `,
      ` ${PAYLOAD}`,
      `${PAYLOAD}\n`,
      PAYLOAD.replace(USER, 'pas-un-uuid'),
      PAYLOAD.replace(USER, `${USER}:x`),
      `SEAL-fpr-v1:${USER}:${'g'.repeat(64)}`,
      `SEAL-fpr-v1::${FINGERPRINT.toLowerCase()}`,
    ]) {
      expect(parseFingerprintQr(text), JSON.stringify(text)).toBeNull()
    }
  })
})
