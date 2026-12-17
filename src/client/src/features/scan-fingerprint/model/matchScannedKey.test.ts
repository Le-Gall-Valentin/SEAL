import { describe, expect, it } from 'vitest'
import { fingerprintQrPayload } from '@/entities/key'
import { matchScannedKey } from './matchScannedKey'

const BOB = {
  userId: '0193a1c2-7d4e-7a10-9b3c-5e6f7a8b9c0b',
  fingerprint: '29E9C1694564624662CCEA21BAE28389594171A501E7BE963EE4D56DFE10C210',
}
const CAROLE = {
  userId: '0193a1c2-7d4e-7a10-9b3c-5e6f7a8b9c0c',
  fingerprint: '68BF379DD8F88A02FCF6F9145068D8D983CA38C91D4789BD38DB26BDD3FF0DF5',
}

describe('features/scan-fingerprint : lecture d’un QR face au contact (KEY-53, ADR 0059 décisions 5 et 6)', () => {
  it('KEY-53 : le QR du contact, avec son empreinte, correspond', () => {
    expect(matchScannedKey(fingerprintQrPayload(BOB.userId, BOB.fingerprint), BOB)).toBe('match')
  })

  it('KEY-53 : le QR de Carole dans la conversation avec Bob est celui d’un autre compte', () => {
    expect(matchScannedKey(fingerprintQrPayload(CAROLE.userId, CAROLE.fingerprint), BOB)).toBe(
      'other_account',
    )
  })

  it('KEY-53 : le compte de Bob avec une autre empreinte ne correspond pas, même à un chiffre près', () => {
    const almost = `${BOB.fingerprint.slice(0, 63)}1`
    expect(matchScannedKey(fingerprintQrPayload(BOB.userId, almost), BOB)).toBe('mismatch')
    expect(matchScannedKey(fingerprintQrPayload(BOB.userId, CAROLE.fingerprint), BOB)).toBe(
      'mismatch',
    )
  })

  it('KEY-53 : un texte qui n’est pas une empreinte SEAL est invalide', () => {
    expect(matchScannedKey('https://exemple.ca', BOB)).toBe('invalid')
    expect(
      matchScannedKey(fingerprintQrPayload(BOB.userId, BOB.fingerprint).replace('v1', 'v2'), BOB),
    ).toBe('invalid')
  })

  it('KEY-53 : l’identifiant attendu se compare sans tenir compte de la casse', () => {
    expect(
      matchScannedKey(fingerprintQrPayload(BOB.userId, BOB.fingerprint), {
        ...BOB,
        userId: BOB.userId.toUpperCase(),
      }),
    ).toBe('match')
  })
})
