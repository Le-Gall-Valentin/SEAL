import { useQueryClient } from '@tanstack/react-query'
import { usePendingKeyChanges } from '@/entities/contact'
import { useCallback, useMemo } from 'react'
import {
  type Conversation,
  counterpartDeleted,
  counterpartOf,
  firstNameOf,
  markConversationsStale,
  memberFirstName,
  refetchConversations,
  sendsReadState,
  useReadPointer,
} from '@/entities/conversation'
import {
  departureOf,
  markGroupOpsStale,
  readUpTo,
  receptionHistory,
  useConversationMessages,
  useReceiptMarks,
} from '@/entities/message'
import { useAcceptKeyChange } from '@/features/accept-key-change'
import {
  Composer,
  useComposeSend,
  useConversationTarget,
  useRestoredDraft,
  useTypingSignal,
} from '@/features/send-message'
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

/** CNV-07 : rien n'est accusé dans un groupe quitté. */
const NOTHING_TO_ACKNOWLEDGE: readonly never[] = []
/** CNV-07 : l'avis d'un groupe quitté occupe la place du composeur, aux mêmes marges (maquettes Conv-*). */
const LEFT_PADDING = { large: 'px-6 py-4', medium: 'px-4 py-3.5', small: 'px-3.5 py-3.5' } as const

/**
 * CNV-05, CDC 7.5 et 7.7 (ADR 0048) : la conversation ouverte. Le fil vient du moteur de réception, le composeur scelle
 * par l'envoi, « Accepter » adopte la clé montrée (KEY-51) et le pointeur de lecture avance jusqu'au dernier message
 * jugé (CNV-08). Des périodes d'appartenance à relire font relire la vue, sous la garde d'activité (ADR 0046,
 * décision 10). Remonté à chaque conversation : rien ne passe de l'une à l'autre (KEY-41). Hors ligne, le texte attend
 * dans la file (MSG-10) ; la frappe est signalée (CNV-09). Un groupe quitté se relit seulement : ni composeur, ni
 * pointeur de lecture, ni accusé (CNV-07, ADR 0056 décision 9).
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
  const { id, lastServerSeq, memberships, type } = conversation
  // GRP-12, GRP-13 (ADR 0051) : le journal signé d'un groupe, vérifié et confronté à sa vue ; l'envoi le suit.
  const target = useConversationTarget(me, conversation)
  const { journal } = target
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
  // ADR 0056 (décision 31) : pendant la vérification du journal, le texte attend dans la file.
  const send = useComposeSend(id, target.send, target.ready)
  const { restore, onRestored } = useRestoredDraft(id)
  const typing = useTypingSignal(id)

  const upTo = readUpTo(thread.messages)
  // CNV-07 : le serveur refuse pointeur et accusés d'un ancien membre ; rien n'est tenté.
  const reads = sendsReadState(conversation)
  useReadPointer(reads ? conversation : null, reads ? upTo : null)
  // NR-04 : le lecteur accuse ce qu'il reçoit et lit ; l'émetteur voit « Distribué » et « Lu » (ADR 0049).
  useReceiptSender(id, reads ? thread.messages : NOTHING_TO_ACKNOWLEDGE, me, reads ? upTo : null)
  const receipts = useReceiptMarks(thread.messages, me)

  // KEY-51 : une alerte par membre dont une nouvelle clé attend l'acceptation (ADR 0048, décision 11), et pour l'acteur
  // du journal dont la clé a changé, même parti (ADR 0052, décision 3).
  const changedActor = journal.state === 'key_changed' ? journal.userId : null
  const others = useMemo(() => {
    // ACC-07, ADR 0061 (décision 13) : aucune action de clé pour un compte supprimé.
    const ids = conversation.members
      .filter((member) => member.userId !== me && !member.deleted)
      .map((member) => member.userId)
    return changedActor === null || ids.includes(changedActor) ? ids : [...ids, changedActor]
  }, [conversation.members, me, changedActor])
  const changedKeys = usePendingKeyChanges(me, others)

  const counterpart = counterpartOf(conversation, me)
  // KEY-52, ADR 0054 (décisions 13 et 20) : la clé du contact d'une directe, relue et vérifiée dès l'ouverture.
  useObservedContactKey(
    me,
    conversation.type === 'DIRECT' && counterpart?.deleted !== true
      ? counterpart?.userId
      : undefined,
  )
  const placeholder =
    conversation.type === 'GROUP'
      ? t('composeGroup', { name: isolate(title) })
      : t('composeDirect', {
          // ACC-07 : la directe d'un compte supprimé garde son titre entier, « Compte supprimé ».
          name: isolate(
            counterpart?.deleted === true ? title : firstNameOf(counterpart?.displayName ?? title),
          ),
        })
  // ADR 0061 (décisions 7, 8 et 14) : ni composeur ni texte de départ tant que le journal n'a pas dit qui est parti.
  const closed = conversation.left || counterpartDeleted(conversation, me)
  const closingText = !conversation.left
    ? t('deletedDirect')
    : history === null
      ? null
      : departureOf(history, me) === 'removed'
        ? t('removedFromGroup')
        : t('leftGroup')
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
      {closed ? (
        closingText !== null && (
          <p
            className={`m-0 flex-none border-t border-line bg-surface text-center text-[13.5px] leading-[1.45] text-ink-2 ${LEFT_PADDING[variant]}`}
          >
            {closingText}
          </p>
        )
      ) : (
        <Composer
          placeholder={placeholder}
          onSend={send}
          onTyping={typing}
          restore={restore}
          onRestored={onRestored}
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
      )}
    </>
  )
}
