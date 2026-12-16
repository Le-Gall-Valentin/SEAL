import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { PROVIDERS } from './oauthProvidersApi'

describe('entities/oauth-provider : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : PROVIDERS suit ProvidersResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(PROVIDERS, 'ProvidersResponse')).toEqual([])
  })
})
