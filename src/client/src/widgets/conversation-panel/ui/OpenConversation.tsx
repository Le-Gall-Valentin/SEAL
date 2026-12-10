import { useQueryClient } from '@tanstack/react-query'
import { usePendingKeyChanges } from '@/entities/contact'
import { useCallback, useEffect, useMemo, useRef } from 'react'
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
import {
  type GroupVerdict,
  markGroupOpsStale,
  readUpTo,
  receptionHistory,
  useConversationMessages,
  useGroupJournal,
  useReceiptMarks,
} from '@/entities/message'
import { useAcceptKeyChange } from '@/features/accept-key-change'
import { Composer, type SendTarget, useSendMessage } from '@/features/send-message'
import { useObservedContactKey } from '@/features/verify-key'
import { useReceiptSender } from '@/features/send-receipts'
import { useMessages } from '@/shared/i18n'
import { isolate, useMountedActivityGate } from '@/shared/lib'
import { conversationPanelMessages } from '../i18n'
import { GroupIntegrityAlert } from './GroupIntegrityAlert'
import { KeyChangeAlert } from './KeyChangeAlert'
import { MessageThread } from './MessageThread'

interface OpenConversationProps {
  readonly me: string
  readonly conversation: Conversation
  readonly title: string
  readonly variant: 'large' | 'medium' | 'small'
  /** KEY-52 : ouvre la comparaison des empreintes d'un membre (ADR 0054, décision 6). */
  readonly onCompare: (userId: string) => void
}

/**
 * CDC 7.5 étape 1 : la conversation telle que l'envoi la lit (membres actifs, dernier `senderSeq`). En groupe, les
 * membres et `groupSeq` viennent du journal signé vérifié ; tant qu'il ne l'est pas, `groupSeq` vaut 0 et rien ne part
 * (GRP-12, GRP-13, ADR 0051).
 */
function targetOf(conversation: Conversation, journal: GroupVerdict): SendTarget {
  const base = {
    id: conversation.id,
    type: conversation.type,
    lastSenderSeq: conversation.lastSenderSeq,
  }
  if (conversation.type === 'DIRECT') {
    return { ...base, memberIds: conversation.members.map((member) => member.userId), groupSeq: 0 }
  }
  return journal.state === 'verified'
    ? { ...base, memberIds: [...journal.group.arrivals.keys()], groupSeq: journal.group.seq }
    : { ...base, memberIds: [], groupSeq: 0 }
}

/**
 * CNV-05, CDC 7.5 et 7.7 (ADR 0048) : la conversation ouverte. Le fil vient du moteur de réception, le composeur scelle
 * par l'envoi, « Accepter » adopte la clé montrée (KEY-51) et le pointeur de lecture avance jusqu'au dernier message
 * jugé (CNV-08). Des périodes d'appartenance à relire font relire la vue, sous la garde d'activité (ADR 0046,
 * décision 10). Remonté à chaque conversation : rien ne passe de l'une à l'autre (KEY-41).
 */
export function OpenConversation({
  me,
  conversation,
  title,
  variant,
  onCompare,
}: OpenConversationProps) {
  const t = useMessages(conversationPanelMessages)
  const client = useQueryClient()
  const gate = useMountedActivityGate()
  const reader = useConversationReader()
  const { id, lastServerSeq, memberships, type, name, members } = conversation
  // GRP-12, GRP-13 (ADR 0051) : le journal signé d'un groupe, vérifié et confronté à sa vue.
  const groupView = useMemo(
    () => (type === 'GROUP' ? { id, name, members } : null),
    [type, id, name, members],
  )
  const refreshView = useCallback(() => reader(id), [reader, id])
  const journal = useGroupJournal(groupView, me, refreshView)
  const latestJournal = useRef(journal)
  useEffect(() => {
    latestJournal.current = journal
  }, [journal])
  // ADR 0053 (décision 2) : le journal cru juge l'étape 8, même pendant une relecture.
  const history = receptionHistory(journal)
  const view = useMemo(
    () => ({
      id,
      lastServerSeq,
      memberships,
      ...(type === 'GROUP' ? { group: { history } } : {}),
    }),
    [id, lastServerSeq, memberships, type, history],
  )
  const onPeriodsStale = useCallback(() => {
    void markConversationsStale(client)
    if (type === 'GROUP') {
      void markGroupOpsStale(client, id)
    }
    gate.run('periods', () => void refetchConversations(client))
  }, [client, gate, type, id])
  const thread = useConversationMessages(view, me, onPeriodsStale)
  const accept = useAcceptKeyChange(me, thread.rejudgeSender)
  const readTarget = useCallback(
    async () => targetOf(await reader(id), latestJournal.current),
    [reader, id],
  )
  const send = useSendMessage(me, readTarget)

  const upTo = readUpTo(thread.messages)
  useReadPointer(conversation, upTo)
  // NR-04 : le lecteur accuse ce qu'il reçoit et lit ; l'émetteur voit « Distribué » et « Lu » (ADR 0049).
  useReceiptSender(id, thread.messages, me, upTo)
  const receipts = useReceiptMarks(thread.messages, me)

  // KEY-51 : une alerte par membre dont une nouvelle clé attend l'acceptation (ADR 0048, décision 11), et pour l'acteur
  // du journal dont la clé a changé, même parti (ADR 0052, décision 3).
  const changedActor = journal.state === 'key_changed' ? journal.userId : null
  const others = useMemo(() => {
    const ids = conversation.members
      .map((member) => member.userId)
      .filter((userId) => userId !== me)
    return changedActor === null || ids.includes(changedActor) ? ids : [...ids, changedActor]
  }, [conversation.members, me, changedActor])
  const changedKeys = usePendingKeyChanges(me, others)

  const counterpart = counterpartOf(conversation, me)
  // KEY-52, ADR 0054 (décisions 13 et 20) : la clé du contact d'une directe, relue et vérifiée dès l'ouverture.
  useObservedContactKey(me, conversation.type === 'DIRECT' ? counterpart?.userId : undefined)
  const placeholder =
    conversation.type === 'GROUP'
      ? t('composeGroup', { name: isolate(title) })
      : t('composeDirect', {
          // ACC-07 : la directe d'un compte supprimé garde son titre entier, « Compte supprimé ».
          name: isolate(
            counterpart?.deleted === true ? title : firstNameOf(counterpart?.displayName ?? title),
          ),
        })
  return (
    <>
      {journal.state === 'compromised' && <GroupIntegrityAlert />}
      {[...changedKeys.keys()].map((userId) => {
        const name = memberFirstName(conversation, userId)
        return (
          <KeyChangeAlert
            key={userId}
            name={name ?? ''}
            // ADR 0052 décision 3 : un acteur du journal parti n'a plus de fiche à comparer ici.
            onCompare={
              name === undefined
                ? undefined
                : () => {
                    onCompare(userId)
                  }
            }
          />
        )
      })}
      <MessageThread
        me={me}
        conversation={conversation}
        title={title}
        thread={thread}
        receipts={receipts}
        pendingKeys={changedKeys}
        onAccept={accept}
        onCompare={onCompare}
        variant={variant}
      />
      <Composer
        placeholder={placeholder}
        onSend={(body) => send(targetOf(conversation, journal), body)}
        firstNameOf={(userId) => memberFirstName(conversation, userId)}
        variant={variant}
        blocked={
          journal.state === 'compromised'
            ? t('groupCompromisedComposer')
            : journal.state === 'key_changed'
              ? { keyChangedFor: journal.userId }
              : undefined
        }
      />
    </>
  )
}
