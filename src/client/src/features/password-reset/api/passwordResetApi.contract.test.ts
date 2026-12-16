import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { RESET_LINK } from './passwordResetApi'

describe('features/password-reset : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : RESET_LINK suit PasswordResetView de src/protocol/openapi.json', () => {
    expect(contractMismatches(RESET_LINK, 'PasswordResetView')).toEqual([])
  })
})
