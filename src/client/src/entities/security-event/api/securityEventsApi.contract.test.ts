import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { SECURITY_EVENTS_PAGE } from './securityEventsApi'

describe('entities/security-event : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : SECURITY_EVENTS_PAGE suit PageViewSecurityEventView de src/protocol/openapi.json', () => {
    expect(contractMismatches(SECURITY_EVENTS_PAGE, 'PageViewSecurityEventView')).toEqual([])
  })
})
