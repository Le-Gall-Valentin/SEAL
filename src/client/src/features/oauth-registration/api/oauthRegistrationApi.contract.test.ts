import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { PENDING } from './oauthRegistrationApi'

describe('features/oauth-registration : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : PENDING suit PendingRegistrationResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(PENDING, 'PendingRegistrationResponse')).toEqual([])
  })
})
