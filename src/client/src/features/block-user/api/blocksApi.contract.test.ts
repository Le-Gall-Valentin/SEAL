import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { BLOCKED } from './blocksApi'

describe('features/block-user : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : BLOCKED.element suit BlockedUserView de src/protocol/openapi.json', () => {
    expect(contractMismatches(BLOCKED.element, 'BlockedUserView')).toEqual([])
  })
})
