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
  THREAD_COLUMN_WIDTH,
  THREAD_GROUP_MARGIN,
  type ThreadItem,
} from '@/entities/message'
import { ExportProofButton } from '@/features/export-proof'
import { KeyChangeBanner } from '@/features/accept-key-change'
import { Avatar } from '@/shared/ui'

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
  const deleted = item.senderId !== null && isDeletedAccount(conversation, item.senderId)
  // ADR 0061 (décision 3) : un ancien membre se nomme par l'identifiant de son certificat vérifié.
  const formerUsername = deleted ? undefined : item.messages[0]?.senderUsername
  // ACC-07, ADR 0055 (décision 14) : un ancien membre supprimé signe « Compte supprimé ».
  const authorName =
    author?.displayName ??
    (deleted
      ? senderName(conversation, item.senderId)
      : formerUsername === undefined
        ? undefined
        : `@${formerUsername}`)
  // Conv-Telephone-Fil : le bloc rouge occupe jusqu'à 88 % du fil, les bulles 82 %.
  const refused = item.messages.every(
    (view) => view.status === 'signature_invalid' || view.status === 'integrity_failed',
  )
  const showAvatar = group && !item.mine
  const nameOf = (userId: string | null) =>
    userId === null ? undefined : senderName(conversation, userId)
  const usernameOf = (userId: string | null) =>
    userId === null ? undefined : memberOf(conversation, userId)?.username
  /**
   * ADR 0061 (décision 3) : l'identifiant vérifié d'un ancien membre ; jamais celui d'un compte supprimé, qui reste
   * « Compte supprimé » sans identifiant (ACC-07, ADR 0055 décision 14).
   */
  const formerOf = (view: MessageView) =>
    view.senderId === null || isDeletedAccount(conversation, view.senderId)
      ? undefined
      : view.senderUsername
  const labelOf = (view: MessageView) => {
    const former = formerOf(view)
    return nameOf(view.senderId) ?? (former === undefined ? undefined : `@${former}`)
  }
  return (
    <li
      className={`${THREAD_GROUP_MARGIN[variant]} flex items-end gap-2 ${item.mine ? 'justify-end' : 'justify-start'}`}
    >
      {showAvatar &&
        (author !== undefined ? (
          <Avatar
            initials={initialsOf(author.displayName)}
            tint={tintOf(author.userId)}
            size={28}
          />
        ) : formerUsername !== undefined && item.senderId !== null ? (
          <Avatar initials={initialsOf(formerUsername)} tint={tintOf(item.senderId)} size={28} />
        ) : (
          <span className="size-7 flex-none" />
        ))}
      <div
        className={`flex ${refused && variant === 'small' ? 'max-w-[88%]' : THREAD_COLUMN_WIDTH[variant]} min-w-0 flex-col gap-0.75 ${item.mine ? 'items-end' : 'items-start'}`}
      >
        {item.messages.map((view, index) => {
          const entry = (
            <MessageEntry
              view={view}
              mine={item.mine}
              first={index === 0}
              last={index === item.messages.length - 1}
              author={showAvatar && index === 0 ? authorName : undefined}
              senderName={labelOf(view)}
              claimedUsername={usernameOf(view.claimedSenderId)}
              gap={view.status === 'gap' ? gapBounds(messages, view) : null}
              receipt={receipts.get(view.messageId)}
              authorUsername={usernameOf(view.senderId) ?? formerOf(view)}
              sealActions={
                view.status === 'verified' ? (
                  <ExportProofButton conversationId={conversation.id} me={me} view={view} />
                ) : undefined
              }
              variant={variant}
            />
          )
          const { senderId, signerIkPublic } = view
          // ACC-07, ADR 0061 (décision 13) : ni « Accepter » ni comparaison pour un compte supprimé.
          return view.status === 'key_changed' &&
            senderId !== null &&
            signerIkPublic !== null &&
            !isDeletedAccount(conversation, senderId) &&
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
