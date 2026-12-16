import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { ACCOUNT } from './sessionApi'

describe('entities/session : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : ACCOUNT suit MeResponse de src/protocol/openapi.json', () => {
    expect(contractMismatches(ACCOUNT, 'MeResponse')).toEqual([])
  })
})
