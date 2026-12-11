import { useCallback, useMemo } from 'react'
import { type Conversation, useConversationReader, useConversations } from '@/entities/conversation'
import { useGroupJournal } from '@/entities/message'
import { waitingConversations } from '../model/offlineQueue'
import { useOfflineQueue } from '../model/offlineQueueStore'
import { useConversationSend } from '../model/useConversationSend'
import { useQueueFlush } from '../model/useQueueFlush'

/**
 * MSG-10, ADR 0056 (décision 8) : à la reconnexion, les messages en attente partent, même si leur conversation n'est
 * plus ouverte. Une reprise par conversation qui a un message en attente ; rien n'est affiché.
 */
export function QueuedSenders({ me }: { readonly me: string }) {
  const { items } = useOfflineQueue()
  const conversations = useConversations().data
  return waitingConversations(items).map((id) => {
    const conversation = conversations?.find((candidate) => candidate.id.toLowerCase() === id)
    // Une conversation absente de la liste (encore à relire) attend la prochaine lecture.
    return conversation === undefined ? null : (
      <QueuedSender key={id} me={me} conversation={conversation} />
    )
  })
}

/** CDC 7.5 étape 1 : la cible se lit comme dans la conversation ouverte, journal du groupe vérifié compris (GRP-12). */
function QueuedSender({
  me,
  conversation,
}: {
  readonly me: string
  readonly conversation: Conversation
}) {
  const reader = useConversationReader()
  const { id, type, name, members } = conversation
  const groupView = useMemo(
    () => (type === 'GROUP' ? { id, name, members } : null),
    [type, id, name, members],
  )
  const refreshView = useCallback(() => reader(id), [reader, id])
  const journal = useGroupJournal(groupView, me, refreshView)
  const send = useConversationSend(me, conversation, journal)
  useQueueFlush(id, type === 'DIRECT' || journal.state !== 'pending', send)
  return null
}
