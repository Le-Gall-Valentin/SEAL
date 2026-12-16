import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { PREFERENCES } from './preferencesApi'
import { PRIVACY } from './privacyApi'

describe('entities/preferences : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : PREFERENCES suit PreferencesBody de src/protocol/openapi.json', () => {
    expect(contractMismatches(PREFERENCES, 'PreferencesBody')).toEqual([])
  })

  it('API-03 : PRIVACY suit PrivacyBody de src/protocol/openapi.json', () => {
    expect(contractMismatches(PRIVACY, 'PrivacyBody')).toEqual([])
  })
})
