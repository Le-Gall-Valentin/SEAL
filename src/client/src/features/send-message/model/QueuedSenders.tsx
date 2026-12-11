import { type Conversation, useConversations } from '@/entities/conversation'
import { waitingConversations } from './offlineQueue'
import { useOfflineQueue } from './offlineQueueStore'
import type { SendResult } from './sendMessage'
import { useConversationTarget } from './useConversationTarget'
import { useQueueFlush } from './useQueueFlush'

/** CNV-07, ADR 0056 (décision 27) : le serveur refuserait l'envoi d'un ancien membre ; rien ne part. */
const LEFT: SendResult = { ok: false, reason: 'refused', code: 'NOT_FOUND' }
const refuseLeft = () => Promise.resolve(LEFT)

/**
 * MSG-10, ADR 0056 (décisions 8 et 25) : les messages en attente partent dès que possible, même si leur conversation
 * n'est plus ouverte. Une reprise par conversation qui a un message en attente ; rien n'est affiché.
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
  const { send, ready } = useConversationTarget(me, conversation)
  // Un message mis en file avant le départ du groupe échoue sans être envoyé (ADR 0056, décision 27).
  useQueueFlush(conversation.id, conversation.left || ready, conversation.left ? refuseLeft : send)
  return null
}
