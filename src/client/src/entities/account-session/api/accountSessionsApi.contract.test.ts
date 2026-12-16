import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { SESSIONS } from './accountSessionsApi'

describe('entities/account-session : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : SESSIONS suit SessionsResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(SESSIONS, 'SessionsResponse')).toEqual([])
  })
})
