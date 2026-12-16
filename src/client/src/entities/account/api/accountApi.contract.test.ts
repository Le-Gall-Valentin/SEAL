import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { LOGIN_METHODS } from './loginMethodsApi'
import { AVAILABILITY } from './usernameAvailabilityApi'

describe('entities/account : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : AVAILABILITY suit UsernameAvailabilityResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(AVAILABILITY, 'UsernameAvailabilityResponse')).toEqual([])
  })

  it('API-03 : LOGIN_METHODS suit LoginMethodsResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(LOGIN_METHODS, 'LoginMethodsResponse')).toEqual([])
  })
})
