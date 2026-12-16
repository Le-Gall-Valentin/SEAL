import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { ENROLLMENT, RECOVERY_CODES } from './totpSetupApi'

describe('features/totp-setup : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : ENROLLMENT suit TotpSetupResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(ENROLLMENT, 'TotpSetupResponse')).toEqual([])
  })

  it('API-03 : RECOVERY_CODES suit RecoveryCodesResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(RECOVERY_CODES, 'RecoveryCodesResponse')).toEqual([])
  })
})
