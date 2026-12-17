import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { AUTHORITY, CONSISTENCY, INCLUSION, REVOCATION_LIST, TREE_HEAD } from './authorityApi'

describe('entities/authority : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : AUTHORITY suit AuthorityView de src/protocol/openapi.json', () => {
    expect(contractMismatches(AUTHORITY, 'AuthorityView')).toEqual([])
  })

  it('API-03 : REVOCATION_LIST suit CrlView de src/protocol/openapi.json', () => {
    expect(contractMismatches(REVOCATION_LIST, 'CrlView')).toEqual([])
  })
})

describe('entities/authority : contrat du journal de transparence (API-03, KEY-15)', () => {
  it.each([
    [TREE_HEAD, 'SthView'],
    [INCLUSION, 'InclusionView'],
    [CONSISTENCY, 'ConsistencyView'],
  ] as const)('API-03 : le schéma suit %#', (schema, view) => {
    expect(contractMismatches(schema, view)).toEqual([])
  })
})
