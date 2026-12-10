import { Fragment } from 'react'
import { initialsOf } from '@/entities/account'
import {
  type Conversation,
  isDeletedAccount,
  memberOf,
  useSenderName,
} from '@/entities/conversation'
import { tintOf } from '@/entities/friend'
import {
  gapBounds,
  MessageEntry,
  type MessageView,
  type ReceiptMark,
  type ThreadItem,
} from '@/entities/message'
import { ExportProofButton } from '@/features/export-proof'
import { KeyChangeBanner } from '@/features/accept-key-change'
import { Avatar } from '@/shared/ui'

/** Maquettes Conv-Ordinateur, Conv-Tablette, Conv-Telephone-Fil : marge des groupes (14, 12, 10 px), largeur des bulles. */
const GROUP_MARGIN = { large: 'mt-3.5', medium: 'mt-3', small: 'mt-2.5' } as const
const COLUMN_WIDTH = {
  large: 'max-w-[min(80%,544px)]',
  medium: 'max-w-[82%]',
  small: 'max-w-[82%]',
} as const

/**
 * CNV-05, maquette Conv-Ordinateur : un groupe de messages consécutifs d'un auteur ; dans un groupe, son avatar et son
 * nom en tête. KEY-51 : la pastille et « Accepter » sous le dernier message de l'auteur à la nouvelle clé.
 */
export function MessageGroup({
  me,
  item,
  conversation,
  messages,
  receipts,
  lastKeyChange,
  onAccept,
  onCompare,
  variant,
}: {
  readonly me: string
  readonly item: Extract<ThreadItem, { kind: 'group' }>
  readonly conversation: Conversation
  readonly messages: readonly MessageView[]
  readonly receipts: ReadonlyMap<string, ReceiptMark>
  readonly lastKeyChange: ReadonlyMap<string, string>
  readonly onAccept: (senderId: string, shownIkPublic: Uint8Array) => Promise<boolean>
  /** KEY-52 : ouvre la comparaison des empreintes d'un membre. */
  readonly onCompare: (userId: string) => void
  readonly variant: 'large' | 'medium' | 'small'
}) {
  const group = conversation.type === 'GROUP'
  const author = item.senderId === null ? undefined : memberOf(conversation, item.senderId)
  const senderName = useSenderName()
  // ACC-07, ADR 0055 (décision 14) : un ancien membre supprimé signe « Compte supprimé ».
  const authorName =
    author?.displayName ??
    (item.senderId !== null && isDeletedAccount(conversation, item.senderId)
      ? senderName(conversation, item.senderId)
      : undefined)
  // Conv-Telephone-Fil : le bloc rouge occupe jusqu'à 88 % du fil, les bulles 82 %.
  const refused = item.messages.every(
    (view) => view.status === 'signature_invalid' || view.status === 'integrity_failed',
  )
  const showAvatar = group && !item.mine
  const nameOf = (userId: string | null) =>
    userId === null ? undefined : senderName(conversation, userId)
  const usernameOf = (userId: string | null) =>
    userId === null ? undefined : memberOf(conversation, userId)?.username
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
        className={`flex ${refused && variant === 'small' ? 'max-w-[88%]' : COLUMN_WIDTH[variant]} min-w-0 flex-col gap-0.75 ${item.mine ? 'items-end' : 'items-start'}`}
      >
        {item.messages.map((view, index) => {
          const entry = (
            <MessageEntry
              view={view}
              mine={item.mine}
              first={index === 0}
              last={index === item.messages.length - 1}
              author={showAvatar && index === 0 ? authorName : undefined}
              senderName={nameOf(view.senderId)}
              claimedUsername={usernameOf(view.claimedSenderId)}
              gap={view.status === 'gap' ? gapBounds(messages, view) : null}
              receipt={receipts.get(view.messageId)}
              authorUsername={usernameOf(view.senderId)}
              sealActions={
                view.status === 'verified' ? (
                  <ExportProofButton conversationId={conversation.id} me={me} view={view} />
                ) : undefined
              }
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
              onCompare={
                nameOf(senderId) === undefined
                  ? undefined
                  : () => {
                      onCompare(senderId)
                    }
              }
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
