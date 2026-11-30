import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useRef } from 'react'
import { markConversationsStale, refetchConversations } from '@/entities/conversation'
import { markFriendsStale, refetchFriends } from '@/entities/friend'
import { catchUpAll, markKeysStale, receiveRealtime, useMessagesApi } from '@/entities/message'
import { type RealtimeEvent, useRealtime } from '@/entities/session'
import { type ActivityGate, createActivityGate, useClock } from '@/shared/lib'

/**
 * FRD-04, CNV-04, TRN-15 : les trames du serveur et chaque (re)connexion rendent périmées les listes concernées ; elles
 * sont relues si l'utilisateur a agi depuis moins d'une minute, sinon à sa prochaine action ou à son retour sur
 * l'onglet. Une connexion tombée ne rouvre qu'aux mêmes conditions. Une page laissée ouverte expire donc même quand
 * ses amis agissent (AUTH-52, ADR 0043 point 4, ADR 0044 décisions 1 et 2).
 */
export function useRealtimeUpdates(): void {
  const client = useQueryClient()
  const messages = useMessagesApi()
  const clock = useClock()
  const now = useEffectEvent(() => clock.now())
  const gate = useRef<ActivityGate | null>(null)
  // Avant la connexion de useRealtime : les effets d'un composant partent dans l'ordre de leurs appels. Créée une
  // seule fois : une garde recréée jetterait une réouverture en attente.
  useEffect(() => {
    const created = createActivityGate({ now: () => now() })
    gate.current = created
    return () => {
      created.dispose()
      gate.current = null
    }
  }, [])

  const friends = () => {
    void markFriendsStale(client)
    gate.current?.run('friends', () => void refetchFriends(client))
  }
  const conversations = () => {
    void markConversationsStale(client)
    gate.current?.run('conversations', () => void refetchConversations(client))
  }

  useRealtime({
    onEvent: (event: RealtimeEvent) => {
      switch (event.type) {
        case 'friend.request':
        case 'friend.update':
          friends()
          break
        case 'conv.update':
          conversations()
          break
        case 'msg.new':
          // MSG-27, AUTH-52 : le message est rangé sans requête ; la conversation ouverte l'ouvre.
          receiveRealtime(client, {
            conversationId: event.conversationId,
            serverSeq: event.serverSeq,
            serverReceivedAt: event.serverReceivedAt,
            envelope: event.envelope,
          })
          break
        case 'key.changed':
          // KEY-34 : clés et certificats relus au prochain usage ; les conversations, sous la garde d'activité.
          void markKeysStale(client, event.userId)
          conversations()
          break
      }
    },
    onOpen: () => {
      friends()
      conversations()
      // TRN-15 : ce que la coupure a manqué, par after, sous la même garde (AUTH-52).
      gate.current?.run('messages', () => void catchUpAll(client, messages))
    },
    beforeReconnect: (resume) => {
      if (gate.current === null) {
        resume()
      } else {
        gate.current.run('reconnect', resume)
      }
    },
  })
}
