import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import type { Conversation } from '../api/IConversationsApi'
import { useConversationsApi } from './conversationsPort'
import { conversationKey } from './useConversations'

/**
 * CDC 7.5 étape 1, ADR 0047 (point 3) : relit la vue d'une conversation au serveur (membres, dernier `senderSeq`),
 * même en cache, et la range comme détail. L'envoi s'en sert après un refus récupérable.
 */
export function useConversationReader(): (id: string) => Promise<Conversation> {
  const api = useConversationsApi()
  const client = useQueryClient()
  return useCallback(
    (id: string) =>
      client.query({
        queryKey: conversationKey(id),
        queryFn: ({ signal }) => api.get(id, signal),
        staleTime: 0,
      }),
    [api, client],
  )
}
