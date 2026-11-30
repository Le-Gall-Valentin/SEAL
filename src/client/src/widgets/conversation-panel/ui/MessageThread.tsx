import { Fragment } from 'react'
import { initialsOf } from '@/entities/account'
import { type Conversation, memberFirstName } from '@/entities/conversation'
import { tintOf } from '@/entities/friend'
import {
  type ConversationMessages,
  gapBounds,
  MessageEntry,
  type MessageView,
  type ThreadItem,
  threadItems,
} from '@/entities/message'
import { KeyChangeBanner } from '@/features/accept-key-change'
import { useMessages } from '@/shared/i18n'
import { isolate, useNow } from '@/shared/lib'
import { Avatar, LoadErrorState } from '@/shared/ui'
import { conversationPanelMessages } from '../i18n'
import { useThreadScroll } from '../model/useThreadScroll'
import { ThreadSkeleton } from './ThreadSkeleton'

interface MessageThreadProps {
  readonly me: string
  readonly conversation: Conversation
  readonly title: string
  readonly thread: ConversationMessages
  /** KEY-51 : accepte la clé montrée par un message `key_changed`. */
  readonly onAccept: (senderId: string, shownIkPublic: Uint8Array) => Promise<boolean>
  readonly variant: 'large' | 'medium' | 'small'
}

/** CNV-05 : les dates du fil (« Aujourd’hui », « Hier ») changent avec le jour ; relues à la minute. */
const MINUTE_MS = 60_000
/** Maquettes Conv-Ordinateur (8, 24, 20 px), Conv-Tablette (8, 16, 16 px) et Conv-Telephone-Fil (8, 14, 14 px). */
const PADDING = { large: 'px-6 pb-5', medium: 'px-4 pb-4', small: 'px-3.5 pb-3.5' } as const
/** Mêmes maquettes : marge des groupes (14, 12, 10 px), séparateur de jour (18, 18, 16 px), largeur des bulles. */
const GROUP_MARGIN = { large: 'mt-3.5', medium: 'mt-3', small: 'mt-2.5' } as const
const DAY_MARGIN = { large: 'mt-4.5', medium: 'mt-4.5', small: 'mt-4' } as const
const COLUMN_WIDTH = {
  large: 'max-w-[min(80%,544px)]',
  medium: 'max-w-[82%]',
  small: 'max-w-[82%]',
} as const

/**
 * CNV-05, CDC 7.7, maquette Conv-Ordinateur : le fil chiffré de la conversation ouverte, en journal (`role="log"`),
 * par jour et par auteur. Dans un groupe, l'avatar et le nom de l'autre en tête de son groupe de messages ; GRP-05,
 * l'annonce de l'arrivée en tête du fil. Maquette Etats : squelette pendant la lecture, « Réessayer » en échec.
 */
export function MessageThread({
  me,
  conversation,
  title,
  thread,
  onAccept,
  variant,
}: MessageThreadProps) {
  const t = useMessages(conversationPanelMessages)
  const now = useNow(MINUTE_MS)
  const { messages, hasOlder, loadOlder } = thread
  const { ref, onScroll, loadingOlder } = useThreadScroll(messages, hasOlder, loadOlder, me)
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
  if (messages.length === 0 && !hasOlder) {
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
  const items = threadItems(messages, me, now)
  // KEY-51, ADR 0048 décision 11 : une pastille et un « Accepter » par contact, pour son dernier message à la nouvelle
  // clé (celle à adopter).
  const lastKeyChange = new Map(
    messages.flatMap((message) =>
      message.status === 'key_changed' && message.senderId !== null
        ? [[message.senderId, message.messageId] as const]
        : [],
    ),
  )
  return (
    <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
      <ol
        role="log"
        aria-live="polite"
        aria-busy={loadingOlder}
        aria-label={t('threadLabel', { title: isolate(title) })}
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
              item={item}
              conversation={conversation}
              messages={messages}
              lastKeyChange={lastKeyChange}
              onAccept={onAccept}
              variant={variant}
            />
          ),
        )}
      </ol>
    </div>
  )
}

function MessageGroup({
  item,
  conversation,
  messages,
  lastKeyChange,
  onAccept,
  variant,
}: {
  readonly item: Extract<ThreadItem, { kind: 'group' }>
  readonly conversation: Conversation
  readonly messages: readonly MessageView[]
  readonly lastKeyChange: ReadonlyMap<string, string>
  readonly onAccept: MessageThreadProps['onAccept']
  readonly variant: MessageThreadProps['variant']
}) {
  const group = conversation.type === 'GROUP'
  const author =
    item.senderId === null
      ? undefined
      : conversation.members.find(
          (member) => member.userId.toLowerCase() === item.senderId?.toLowerCase(),
        )
  const showAvatar = group && !item.mine
  const nameOf = (userId: string | null) =>
    userId === null ? undefined : memberFirstName(conversation, userId)
  const usernameOf = (userId: string | null) =>
    userId === null
      ? undefined
      : conversation.members.find((member) => member.userId.toLowerCase() === userId)?.username
  return (
    <li
      className={`${GROUP_MARGIN[variant]} flex items-end gap-2 ${item.mine ? 'justify-end' : 'justify-start'}`}
    >
      {showAvatar &&
        (author === undefined ? (
          <span className="size-7 flex-none" />
        ) : (
          <Avatar
            initials={initialsOf(author.displayName)}
            tint={tintOf(author.userId)}
            size={28}
          />
        ))}
      <div
        className={`flex ${COLUMN_WIDTH[variant]} min-w-0 flex-col gap-0.75 ${item.mine ? 'items-end' : 'items-start'}`}
      >
        {item.messages.map((view, index) => {
          const entry = (
            <MessageEntry
              view={view}
              mine={item.mine}
              first={index === 0}
              last={index === item.messages.length - 1}
              author={showAvatar && index === 0 ? author?.displayName : undefined}
              senderName={nameOf(view.senderId)}
              claimedUsername={usernameOf(view.claimedSenderId)}
              gap={view.status === 'gap' ? gapBounds(messages, view) : null}
              variant={variant}
            />
          )
          const { senderId, signerIkPublic } = view
          return view.status === 'key_changed' &&
            senderId !== null &&
            signerIkPublic !== null &&
            lastKeyChange.get(senderId) === view.messageId ? (
            <KeyChangeBanner
              key={view.serverSeq}
              name={nameOf(senderId)}
              onAccept={() => onAccept(senderId, signerIkPublic)}
            >
              {entry}
            </KeyChangeBanner>
          ) : (
            <Fragment key={view.serverSeq}>{entry}</Fragment>
          )
        })}
      </div>
    </li>
  )
}
