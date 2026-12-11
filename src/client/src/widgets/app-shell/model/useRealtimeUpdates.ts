import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useEffectEvent, useRef } from 'react'
import {
  clearTyping,
  markConversationsStale,
  recordIncomingMessage,
  recordTyping,
  refetchConversations,
} from '@/entities/conversation'
import { markFriendsStale, refetchFriends } from '@/entities/friend'
import { useContactRegistry } from '@/entities/contact'
import { recheckKeys, useKeyStore } from '@/entities/keyring'
import {
  catchUpAll,
  claimedSenderOf,
  markKeysStale,
  readUserKeys,
  receiveGroupOp,
  receiveRealtime,
  receiveRelayedReceipts,
  useMessagesApi,
} from '@/entities/message'
import {
  type RealtimeEvent,
  type RealtimeStatus,
  useCurrentAccount,
  useRealtime,
} from '@/entities/session'
import { type ActivityGate, createActivityGate, useClock } from '@/shared/lib'
import { useMessageNotifier } from '@/features/notify-messages'
import { observeKeyChange } from '@/features/verify-key'

/**
 * FRD-04, CNV-04, TRN-15 : les trames du serveur et chaque (re)connexion rendent périmées les listes concernées ; elles
 * sont relues si l'utilisateur a agi depuis moins d'une minute, sinon à sa prochaine action ou à son retour sur
 * l'onglet. Une connexion tombée ne rouvre qu'aux mêmes conditions. Une page laissée ouverte expire donc même quand
 * ses amis agissent (AUTH-52, ADR 0043 point 4, ADR 0044 décisions 1 et 2).
 */
export function useRealtimeUpdates(locked = false): RealtimeStatus {
  const client = useQueryClient()
  const messages = useMessagesApi()
  const store = useKeyStore()
  const ownerId = useCurrentAccount().data?.id
  const contacts = useContactRegistry(ownerId ?? '')
  // ADR 0056 (décision 4) : le verrou est relu au moment de montrer l'aperçu, pas figé à la réception.
  const lockedNow = useRef(locked)
  useEffect(() => {
    lockedNow.current = locked
  }, [locked])
  const isLocked = useCallback(() => lockedNow.current, [])
  const notify = useMessageNotifier(ownerId ?? '', isLocked)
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

  return useRealtime({
    onEvent: (event: RealtimeEvent) => {
      switch (event.type) {
        case 'friend.request':
        case 'friend.update':
          friends()
          break
        case 'conv.update':
          conversations()
          break
        case 'msg.new': {
          // MSG-27, AUTH-52 : le message est rangé sans requête ; la conversation ouverte l'ouvre.
          const message = {
            conversationId: event.conversationId,
            serverSeq: event.serverSeq,
            serverReceivedAt: event.serverReceivedAt,
            envelope: event.envelope,
            ...(event.timestampToken === undefined ? {} : { timestampToken: event.timestampToken }),
          }
          receiveRealtime(client, message)
          // CNV-04 : le serveur n'envoie pas conv.update pour un message ; la liste se met à jour d'elle-même. Les
          // non-lus comptent les messages annoncés par un autre, comme le serveur.
          const claimed = claimedSenderOf(event.envelope)
          const mine = claimed === ownerId?.toLowerCase()
          // CNV-09 : le message de l'auteur annoncé efface sa bulle « écrit » ; rien n'est montré de plus.
          if (claimed !== null && !mine) {
            clearTyping(client, event.conversationId, claimed)
          }
          if (!recordIncomingMessage(client, message, !mine)) {
            conversations()
          }
          // ACC-05 : l'aperçu ouvre l'enveloppe de cette trame, aux règles de la conversation rangée.
          if (!mine) {
            notify(event.conversationId, message)
          }
          break
        }
        case 'group.op':
          // GRP-10, ADR 0051 (décision 5) : l'opération rejoint le journal en cache, vérifié à l'affichage du groupe ;
          // la liste se relit sous la garde d'activité, comme pour conv.update qu'elle remplace.
          receiveGroupOp(client, event.op)
          conversations()
          break
        case 'typing':
          // CNV-09, ADR 0056 (décision 7) : éphémère, en mémoire seulement, sans requête (AUTH-52).
          recordTyping(client, event.conversationId, event.userId, clock.now())
          break
        case 'receipt.new':
          // NR-05 : accusés relayés, vérifiés à l'affichage de ses messages (ADR 0049, décision 13).
          receiveRelayedReceipts(client, event.receipts)
          break
        case 'key.changed':
          // KEY-34 : clés et certificats relus au prochain usage ; les conversations, sous la garde d'activité.
          void markKeysStale(client, event.userId)
          if (event.userId === ownerId) {
            // Sa propre clé a changé ailleurs : la garde des clés compare le certificat servi (ADR 0047, point 6).
            void recheckKeys(client, ownerId)
          } else if (ownerId !== undefined) {
            // KEY-51 : la nouvelle clé est inscrite au registre avant le prochain envoi, sous la garde d'activité.
            const userId = event.userId
            gate.current?.run(`key:${userId}`, () => {
              void observeKeyChange(
                {
                  store,
                  contacts,
                  userKeys: (id) => readUserKeys(client, messages, id, true),
                  now: () => clock.now(),
                },
                userId,
              ).catch(() => undefined)
            })
          }
          conversations()
          break
      }
    },
    onOpen: () => {
      friends()
      conversations()
      // TRN-15 : ce que la coupure a manqué, par after, sous la même garde (AUTH-52).
      const catchUpLater = (): void => {
        gate.current?.run('messages', () => {
          // A10 : un échec (réseau) repart à la prochaine action, sans rejet non géré.
          catchUpAll(client, messages).catch(catchUpLater)
        })
      }
      catchUpLater()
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
