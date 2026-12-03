import { useQueryClient } from '@tanstack/react-query'
import { usePendingKeyChanges } from '@/entities/contact'
import { useCallback, useMemo } from 'react'
import {
  type Conversation,
  counterpartOf,
  firstNameOf,
  markConversationsStale,
  memberFirstName,
  refetchConversations,
  useConversationReader,
  useReadPointer,
} from '@/entities/conversation'
import { readUpTo, useConversationMessages, useReceiptMarks } from '@/entities/message'
import { useAcceptKeyChange } from '@/features/accept-key-change'
import { Composer, type SendTarget, useSendMessage } from '@/features/send-message'
import { useReceiptSender } from '@/features/send-receipts'
import { useMessages } from '@/shared/i18n'
import { isolate, useMountedActivityGate } from '@/shared/lib'
import { conversationPanelMessages } from '../i18n'
import { KeyChangeAlert } from './KeyChangeAlert'
import { MessageThread } from './MessageThread'

interface OpenConversationProps {
  readonly me: string
  readonly conversation: Conversation
  readonly title: string
  readonly variant: 'large' | 'medium' | 'small'
}

/** CDC 7.5 étape 1 : la conversation telle que l'envoi la lit (membres actifs, dernier `senderSeq`). */
function targetOf(conversation: Conversation): SendTarget {
  return {
    id: conversation.id,
    type: conversation.type,
    memberIds: conversation.members.map((member) => member.userId),
    lastSenderSeq: conversation.lastSenderSeq,
  }
}

/**
 * CNV-05, CDC 7.5 et 7.7 (ADR 0048) : la conversation ouverte. Le fil vient du moteur de réception, le composeur scelle
 * par l'envoi, « Accepter » adopte la clé montrée (KEY-51) et le pointeur de lecture avance jusqu'au dernier message
 * jugé (CNV-08). Des périodes d'appartenance à relire font relire la vue, sous la garde d'activité (ADR 0046,
 * décision 10). Remonté à chaque conversation : rien ne passe de l'une à l'autre (KEY-41).
 */
export function OpenConversation({ me, conversation, title, variant }: OpenConversationProps) {
  const t = useMessages(conversationPanelMessages)
  const client = useQueryClient()
  const gate = useMountedActivityGate()
  const reader = useConversationReader()
  const { id, lastServerSeq, memberships } = conversation
  const view = useMemo(() => ({ id, lastServerSeq, memberships }), [id, lastServerSeq, memberships])
  const onPeriodsStale = useCallback(() => {
    void markConversationsStale(client)
    gate.run('periods', () => void refetchConversations(client))
  }, [client, gate])
  const thread = useConversationMessages(view, me, onPeriodsStale)
  const accept = useAcceptKeyChange(me, thread.rejudgeSender)
  const readTarget = useCallback(async () => targetOf(await reader(id)), [reader, id])
  const send = useSendMessage(me, readTarget)

  const upTo = readUpTo(thread.messages)
  useReadPointer(conversation, upTo)
  // NR-04 : le lecteur accuse ce qu'il reçoit et lit ; l'émetteur voit « Distribué » et « Lu » (ADR 0049).
  useReceiptSender(id, thread.messages, me, upTo)
  const receipts = useReceiptMarks(thread.messages, me)

  // KEY-51 : une alerte par membre dont une nouvelle clé attend l'acceptation (ADR 0048, décision 11).
  const others = useMemo(
    () => conversation.members.map((member) => member.userId).filter((userId) => userId !== me),
    [conversation.members, me],
  )
  const changedKeys = usePendingKeyChanges(me, others)

  const counterpart = counterpartOf(conversation, me)
  const placeholder =
    conversation.type === 'GROUP'
      ? t('composeGroup', { name: isolate(title) })
      : t('composeDirect', { name: isolate(firstNameOf(counterpart?.displayName ?? title)) })
  return (
    <>
      {[...changedKeys.keys()].map((userId) => (
        <KeyChangeAlert key={userId} name={memberFirstName(conversation, userId) ?? ''} />
      ))}
      <MessageThread
        me={me}
        conversation={conversation}
        title={title}
        thread={thread}
        receipts={receipts}
        pendingKeys={changedKeys}
        onAccept={accept}
        variant={variant}
      />
      <Composer
        placeholder={placeholder}
        onSend={(body) => send(targetOf(conversation), body)}
        firstNameOf={(userId) => memberFirstName(conversation, userId)}
        variant={variant}
      />
    </>
  )
}
