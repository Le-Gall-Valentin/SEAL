import { useCallback, useEffect, useRef } from 'react'
import { type Conversation, useConversationReader } from '@/entities/conversation'
import type { GroupVerdict } from '@/entities/message'
import { waitingIn } from './offlineQueue'
import { useOfflineQueue } from './offlineQueueStore'
import type { SendResult } from './sendMessage'
import { targetOf } from './sendTarget'
import { useSendMessage } from './useSendMessage'

/** MSG-10 : le texte attend dans la file ; le composeur se vide comme après un accusé. */
export type ComposeOutcome = SendResult | { readonly ok: true; readonly queued: true }

const QUEUED: ComposeOutcome = { ok: true, queued: true }

/**
 * CDC 7.5 : l'envoi d'un texte dans `conversation`, la cible lue de sa vue et du journal vérifié ; une relecture
 * (ADR 0047, point 3) relit la vue et prend le journal du moment.
 */
export function useConversationSend(
  me: string,
  conversation: Conversation,
  journal: GroupVerdict,
): (body: string) => Promise<SendResult> {
  const reader = useConversationReader()
  const latest = useRef(journal)
  useEffect(() => {
    latest.current = journal
  }, [journal])
  const { id } = conversation
  const readTarget = useCallback(
    async () => targetOf(await reader(id), latest.current),
    [reader, id],
  )
  const send = useSendMessage(me, readTarget)
  return useCallback(
    (body: string) => send(targetOf(conversation, journal), body),
    [send, conversation, journal],
  )
}

/**
 * MSG-10, ADR 0056 (décisions 8 et 31) : hors ligne, derrière des messages qui attendent déjà dans cette conversation
 * (pour garder l'ordre), ou tant que la cible n'est pas lisible (journal du groupe en vérification), le texte rejoint la
 * file ; sinon il part tout de suite.
 */
export function useComposeSend(
  conversationId: string,
  send: (body: string) => Promise<SendResult>,
  ready = true,
): (body: string) => Promise<ComposeOutcome> {
  const { offline, items, enqueue } = useOfflineQueue()
  const behind = waitingIn(items, conversationId).length > 0
  return useCallback(
    (body: string) => {
      if (offline || behind || !ready) {
        enqueue(conversationId, body)
        return Promise.resolve(QUEUED)
      }
      return send(body)
    },
    [offline, behind, ready, enqueue, conversationId, send],
  )
}
