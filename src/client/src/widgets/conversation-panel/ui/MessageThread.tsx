import { type Conversation, memberFirstName, useTypists } from '@/entities/conversation'
import { type ConversationMessages, type ReceiptMark, threadItems } from '@/entities/message'
import { QueuedMessages, useQueuedIn } from '@/features/send-message'
import { useDateStyle, useMessages } from '@/shared/i18n'
import { isolate, useNow } from '@/shared/lib'
import { LoadErrorState } from '@/shared/ui'
import { conversationPanelMessages } from '../i18n'
import { useThreadScroll } from '../model/useThreadScroll'
import { MessageGroup } from './MessageGroup'
import { ThreadSkeleton } from './ThreadSkeleton'
import { TypingBubbles } from './TypingBubbles'

interface MessageThreadProps {
  readonly me: string
  readonly conversation: Conversation
  readonly title: string
  readonly thread: ConversationMessages
  /** NR-04 : « Distribué » ou « Lu » de ses messages, d'après les accusés vérifiés (ADR 0049, décision 13). */
  readonly receipts: ReadonlyMap<string, ReceiptMark>
  /** KEY-51 : la clé en attente de chaque membre, la seule qu'« Accepter » peut adopter. */
  readonly pendingKeys: ReadonlyMap<string, Uint8Array>
  /** KEY-51 : accepte la clé montrée par un message `key_changed`. */
  readonly onAccept: (senderId: string, shownIkPublic: Uint8Array) => Promise<boolean>
  readonly onCompare: (userId: string) => void
  readonly variant: 'large' | 'medium' | 'small'
}

/** CNV-05 : les dates du fil (« Aujourd’hui », « Hier ») changent avec le jour ; relues à la minute. */
const MINUTE_MS = 60_000
/** Maquettes Conv-Ordinateur (8, 24, 20 px), Conv-Tablette (8, 16, 16 px) et Conv-Telephone-Fil (8, 14, 14 px). */
const PADDING = { large: 'px-6 pb-5', medium: 'px-4 pb-4', small: 'px-3.5 pb-3.5' } as const
/** Mêmes maquettes : séparateur de jour (18, 18, 16 px). */
const DAY_MARGIN = { large: 'mt-4.5', medium: 'mt-4.5', small: 'mt-4' } as const

/**
 * CNV-05, CDC 7.7, maquette Conv-Ordinateur : le fil chiffré de la conversation ouverte, en journal (`role="log"`),
 * par jour et par auteur. Dans un groupe, l'avatar et le nom de l'autre en tête de son groupe de messages ; GRP-05,
 * l'annonce de l'arrivée en tête du fil. Maquette Etats : squelette pendant la lecture, « Réessayer » en échec. Au
 * bas du fil, les messages en attente d'envoi (MSG-10), puis les bulles « X écrit » (CNV-09).
 */
export function MessageThread({
  me,
  conversation,
  title,
  thread,
  receipts,
  pendingKeys,
  onAccept,
  onCompare,
  variant,
}: MessageThreadProps) {
  const t = useMessages(conversationPanelMessages)
  const style = useDateStyle()
  const now = useNow(MINUTE_MS)
  const { messages, hasOlder, loadOlder } = thread
  const { ref, onScroll, loadingOlder } = useThreadScroll(messages, hasOlder, loadOlder, me)
  const queued = useQueuedIn(conversation.id)
  const typists = useTypists(conversation.id)
  const group = conversation.type === 'GROUP'
  const arrival = group && !hasOlder && (
    <p className="m-0 max-w-96 self-center rounded-full bg-sunken px-3 py-1.5 text-center text-[12.5px] text-ink-2">
      {t('arrival')}
    </p>
  )

  if (thread.loading) {
    return <ThreadSkeleton label={t('loading')} />
  }
  if (thread.failed) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <LoadErrorState heading="h3" onRetry={thread.reload} />
      </div>
    )
  }
  if (messages.length === 0 && !hasOlder && queued.length === 0 && typists.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 py-8 text-center">
        {arrival}
        <div className="flex flex-col items-center">
          <p className="m-0 text-[15px] font-semibold">{t('emptyTitle')}</p>
          <p className="m-0 mt-1 text-[13.5px] text-ink-3">{t('emptyText')}</p>
        </div>
      </div>
    )
  }
  const items = threadItems(messages, me, now, style)
  // KEY-51, ADR 0048 décision 11 : une pastille et un « Accepter » par contact, sous son dernier message signé par la
  // clé en attente (la seule adoptable) ; ouvert du plus récent au plus ancien, le fil peut en montrer d'autres.
  const lastKeyChange = new Map(
    messages.flatMap((message) => {
      const pending = message.senderId === null ? undefined : pendingKeys.get(message.senderId)
      const shown = message.signerIkPublic
      return message.status === 'key_changed' &&
        message.senderId !== null &&
        pending !== undefined &&
        shown !== null &&
        shown.length === pending.length &&
        shown.every((byte, index) => byte === pending[index])
        ? [[message.senderId, message.messageId] as const]
        : []
    }),
  )
  return (
    <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
      <ol
        role="log"
        aria-live="polite"
        aria-busy={loadingOlder}
        aria-label={t('threadLabel', { title: isolate(title) })}
        data-thread=""
        className={`m-0 flex min-h-full list-none flex-col justify-end pt-2 ${PADDING[variant]}`}
      >
        {arrival !== false && <li className="mt-3 flex justify-center">{arrival}</li>}
        {items.map((item) =>
          item.kind === 'day' ? (
            <li
              key={item.key}
              className={`${DAY_MARGIN[variant]} mb-1 flex items-center gap-3 text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase`}
            >
              <span className="h-px flex-1 bg-line" />
              {item.label}
              <span className="h-px flex-1 bg-line" />
            </li>
          ) : (
            <MessageGroup
              key={item.key}
              me={me}
              item={item}
              conversation={conversation}
              messages={messages}
              receipts={receipts}
              lastKeyChange={lastKeyChange}
              onAccept={onAccept}
              onCompare={onCompare}
              variant={variant}
            />
          ),
        )}
        <QueuedMessages
          items={queued}
          firstNameOf={(userId) => memberFirstName(conversation, userId)}
          variant={variant}
        />
        <TypingBubbles conversation={conversation} typists={typists} variant={variant} />
      </ol>
    </div>
  )
}
