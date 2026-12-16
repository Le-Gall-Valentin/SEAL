import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { CERTIFICATE, CHALLENGE, OWN_KEYS, SUBKEY } from './keySchemas'
import { VAULT } from './keysApi'

describe('entities/keyring : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : CHALLENGE suit ChallengeView de src/protocol/openapi.json', () => {
    expect(contractMismatches(CHALLENGE, 'ChallengeView')).toEqual([])
  })

  it('API-03 : CERTIFICATE suit CertificateView de src/protocol/openapi.json', () => {
    expect(contractMismatches(CERTIFICATE, 'CertificateView')).toEqual([])
  })

  it('API-03 : SUBKEY suit SubkeyView de src/protocol/openapi.json', () => {
    expect(contractMismatches(SUBKEY, 'SubkeyView')).toEqual([])
  })

  it('API-03 : OWN_KEYS suit UserKeysView de src/protocol/openapi.json', () => {
    expect(contractMismatches(OWN_KEYS, 'UserKeysView')).toEqual([])
  })

  it('API-03 : VAULT suit VaultView de src/protocol/openapi.json', () => {
    expect(contractMismatches(VAULT, 'VaultView')).toEqual([])
  })
})
