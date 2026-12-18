import { describe, expect, it } from 'vitest'
import { type IdentityResetDeps, resetConfirmed } from './identityReset'

const OWN = 'AAAAAAAAAAAAAAAAAAAAAA'
const SERVED = 'BBBBBBBBBBBBBBBBBBBBBB'

function deps(overrides: Partial<IdentityResetDeps> = {}): IdentityResetDeps {
  return {
    ownSerial: () => Promise.resolve(OWN),
    servedSerial: () => Promise.resolve(SERVED),
    servedVerified: () => Promise.resolve(true),
    servedLogged: () => Promise.resolve(true),
    revokedAt: (serial) => Promise.resolve(serial === OWN ? 1_000 : null),
    ...overrides,
  }
}

describe('KEY-34, ADR 0061 (décision 11) : réinitialisation attestée', () => {
  it('un certificat servi signé par l’Autorité épinglée, inscrit au journal, et l’ancien dans la CRL vérifiée : attestée', async () => {
    await expect(resetConfirmed(deps())).resolves.toBe(true)
  })

  it.each([
    ['sans certificat sur l’appareil', { ownSerial: () => Promise.resolve(undefined) }],
    ['sans certificat servi', { servedSerial: () => Promise.resolve(undefined) }],
    ['le même certificat servi', { servedSerial: () => Promise.resolve(OWN) }],
    [
      'un certificat servi que l’Autorité épinglée ne signe pas (16.1)',
      { servedVerified: () => Promise.resolve(false) },
    ],
    [
      'un certificat servi absent du journal de transparence (ADR 0061, décision 16)',
      { servedLogged: () => Promise.resolve(false) },
    ],
    ['un journal illisible', { servedLogged: () => Promise.reject(new Error('journal')) }],
    ['l’ancien certificat absent de la CRL vérifiée', { revokedAt: () => Promise.resolve(null) }],
    ['une CRL illisible', { revokedAt: () => Promise.reject(new Error('CRL')) }],
    ['une panne de lecture', { servedSerial: () => Promise.reject(new Error('réseau')) }],
  ] as const)('16.1, échec fermé : %s, non attestée', async (_cas, overrides) => {
    await expect(resetConfirmed(deps(overrides))).resolves.toBe(false)
  })
})
