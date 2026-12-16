import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { CONVERSATION_RESPONSE, CONVERSATIONS_PAGE } from './conversationsApi'

describe('entities/conversation : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : CONVERSATION_RESPONSE suit ConversationView de src/protocol/openapi.json', () => {
    expect(contractMismatches(CONVERSATION_RESPONSE, 'ConversationView')).toEqual([])
  })

  it('API-03 : CONVERSATIONS_PAGE suit PageViewConversationView de src/protocol/openapi.json', () => {
    expect(contractMismatches(CONVERSATIONS_PAGE, 'PageViewConversationView')).toEqual([])
  })
})
