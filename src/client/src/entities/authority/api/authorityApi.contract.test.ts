import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { AUTHORITY, REVOCATION_LIST } from './authorityApi'

describe('entities/authority : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : AUTHORITY suit AuthorityView de src/protocol/openapi.json', () => {
    expect(contractMismatches(AUTHORITY, 'AuthorityView')).toEqual([])
  })

  it('API-03 : REVOCATION_LIST suit CrlView de src/protocol/openapi.json', () => {
    expect(contractMismatches(REVOCATION_LIST, 'CrlView')).toEqual([])
  })
})
