import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { OPENED } from './startDirectApi'

describe('features/start-direct-conversation : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : OPENED suit OpenDirectView de src/protocol/openapi.json', () => {
    expect(contractMismatches(OPENED, 'OpenDirectView')).toEqual([])
  })
})
