import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import { FRIEND, RECEIVED, SENT_REQUEST_RESPONSE } from './friendsApi'

describe('entities/friend : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : FRIEND suit FriendView de src/protocol/openapi.json', () => {
    expect(contractMismatches(FRIEND, 'FriendView')).toEqual([])
  })

  it('API-03 : RECEIVED suit ReceivedInvitationView de src/protocol/openapi.json', () => {
    expect(contractMismatches(RECEIVED, 'ReceivedInvitationView')).toEqual([])
  })

  it('API-03 : SENT_REQUEST_RESPONSE suit SentInvitationView de src/protocol/openapi.json', () => {
    expect(contractMismatches(SENT_REQUEST_RESPONSE, 'SentInvitationView')).toEqual([])
  })
})
