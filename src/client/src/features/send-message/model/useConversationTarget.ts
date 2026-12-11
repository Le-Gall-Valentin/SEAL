import { useCallback, useMemo } from 'react'
import { type Conversation, useConversationReader } from '@/entities/conversation'
import { type GroupVerdict, useGroupJournal } from '@/entities/message'
import type { SendResult } from './sendMessage'
import { targetReady } from './sendTarget'
import { useConversationSend } from './useConversationSend'

/** CDC 7.5 étape 1, GRP-12 : ce qu'il faut pour écrire dans une conversation. */
export interface ConversationTarget {
  /** Le journal signé du groupe, vérifié et confronté à sa vue (ADR 0051) ; `pending` pour une directe. */
  readonly journal: GroupVerdict
  /** Scelle et envoie un texte à la cible lue de la vue et du journal. */
  readonly send: (body: string) => Promise<SendResult>
  /** ADR 0056 (décision 31) : la cible est lisible ; sinon le texte attend dans la file. */
  readonly ready: boolean
}

/**
 * CDC 7.5, GRP-12 : le journal d'une conversation et l'envoi qui le suit, partagés par la conversation ouverte et la
 * reprise de la file (MSG-10), pour qu'elles lisent la cible de la même façon.
 */
export function useConversationTarget(me: string, conversation: Conversation): ConversationTarget {
  const reader = useConversationReader()
  const { id, type, name, members } = conversation
  const groupView = useMemo(
    () => (type === 'GROUP' ? { id, name, members } : null),
    [type, id, name, members],
  )
  const refreshView = useCallback(() => reader(id), [reader, id])
  const journal = useGroupJournal(groupView, me, refreshView)
  const send = useConversationSend(me, conversation, journal)
  return { journal, send, ready: targetReady(type, journal) }
}
