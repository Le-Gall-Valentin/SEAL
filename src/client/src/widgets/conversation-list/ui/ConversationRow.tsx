import { Link } from 'react-router'
import {
  type Conversation,
  ConversationAvatar,
  formerMemberLabel,
  useConversationTitle,
  useSenderName,
  useTypists,
} from '@/entities/conversation'
import {
  listTime,
  type MessageView,
  type PreviewState,
  previewOf,
  useGroupCompromised,
} from '@/entities/message'
import { conversationPath, OPENED_FROM_LIST } from '@/shared/config'
import { useDateStyle, useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { Sceau } from '@/shared/ui'
import { conversationListMessages } from '../i18n'

/** CNV-04 : nombre affiché sur la pastille des non-lus, plafonné à « 99+ ». */
function badgeOf(count: number): string {
  return count > 99 ? '99+' : String(count)
}

export function ConversationRow({
  conversation,
  me,
  selected,
  fromList,
  preview,
  now,
}: {
  readonly conversation: Conversation
  readonly me: string
  readonly selected: boolean
  /** ADR 0061 (décision 10) : la liste est seule à l'écran, aucune conversation n'est ouverte. */
  readonly fromList: boolean
  readonly preview: MessageView | undefined
  readonly now: number
}) {
  const titleOf = useConversationTitle()
  const unread = conversation.unreadCount > 0
  // CNV-09, maquette Conv-Ordinateur : le contact d'une directe qui écrit remplace l'aperçu par « écrit… ».
  const typing = useTypists(conversation.id).length > 0 && conversation.type === 'DIRECT'
  const at = conversation.lastEnvelope?.serverReceivedAt
  // GRP-13, ADR 0051 (décision 11) : un groupe jugé compromis à son ouverture le dit à la place de l'aperçu.
  const compromised = useGroupCompromised(conversation.type === 'GROUP' ? conversation.id : null)
  const t = useMessages(conversationListMessages)
  const style = useDateStyle()
  return (
    <li>
      <Link
        to={conversationPath(conversation.id)}
        state={fromList ? OPENED_FROM_LIST : undefined}
        aria-current={selected ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-[14px] px-2.5 py-3 text-ink no-underline ${
          selected ? 'bg-accent-soft' : 'hover:bg-sunken'
        }`}
      >
        <ConversationAvatar conversation={conversation} me={me} size={44} onAccent={selected} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            {/* ADR 0017 : un nom venu d'un autre compte garde sa direction ; seul, il n'a pas besoin d'isolats. */}
            <span
              dir="auto"
              className={`min-w-0 flex-1 truncate fs-[15px] ${unread ? 'font-bold' : 'font-semibold'}`}
            >
              {titleOf(conversation, me) ?? ''}
            </span>
            {at !== undefined && (
              <span
                className={`flex-none fs-[12px] ${unread ? 'font-semibold text-accent-text' : 'text-ink-3'}`}
              >
                {listTime(at, now, style)}
              </span>
            )}
          </span>
          {(preview !== undefined || unread || compromised || typing) && (
            <span className="flex items-center gap-2">
              {compromised ? (
                <span className="flex min-w-0 flex-1 items-center gap-1.25 overflow-hidden fs-[13px] font-semibold whitespace-nowrap text-danger">
                  <Sceau variant="failed" size={14} decorative />
                  <span className="truncate">{t('previewGroupCompromised')}</span>
                </span>
              ) : typing ? (
                <span className="flex min-w-0 flex-1 items-center overflow-hidden fs-[13px] font-semibold whitespace-nowrap text-accent-text">
                  <span className="truncate">{t('previewTyping')}</span>
                </span>
              ) : preview === undefined ? (
                <span className="flex-1" />
              ) : (
                <PreviewLine conversation={conversation} me={me} view={preview} unread={unread} />
              )}
              {unread && (
                <span className="grid h-5 min-w-5 flex-none place-items-center rounded-full bg-accent px-1.5 fs-[11px] font-bold text-on-accent">
                  {badgeOf(conversation.unreadCount)}
                </span>
              )}
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

/** Maquette Conv-Ordinateur : libellé, couleur et sceau de l'aperçu d'un message qui ne montre pas son texte. */
const STATE_LINE = {
  pending: { label: 'previewPending', tone: 'quiet', seal: null },
  key_changed: { label: 'previewKeyChanged', tone: 'warning', seal: 'changed' },
  signature_invalid: { label: 'previewSignatureInvalid', tone: 'danger', seal: 'failed' },
  integrity_failed: { label: 'previewIntegrity', tone: 'danger', seal: 'failed' },
  undecryptable: { label: 'previewUndecryptable', tone: 'quiet', seal: null },
} as const satisfies Record<PreviewState, unknown>

const TONE = {
  quiet: 'text-ink-3',
  warning: 'font-semibold text-warning',
  danger: 'font-semibold text-danger',
} as const

/**
 * CNV-04, ADR 0048 (décision 6) : l'aperçu du dernier message ; échec fermé, un état sans texte. Une anomalie de 7.7
 * garde son texte, en ambre comme l'avertissement du fil.
 */
function PreviewLine({
  conversation,
  me,
  view,
  unread,
}: {
  readonly conversation: Conversation
  readonly me: string
  readonly view: MessageView
  readonly unread: boolean
}) {
  const t = useMessages(conversationListMessages)
  const group = conversation.type === 'GROUP'
  const senderName = useSenderName()
  // ADR 0061 (décision 3) : un ancien membre se nomme par l'identifiant de son certificat vérifié.
  const preview = previewOf(
    view,
    me,
    group,
    (userId) =>
      senderName(conversation, userId) ??
      formerMemberLabel(conversation, userId, view.senderUsername),
  )
  const base =
    'flex min-w-0 flex-1 items-center gap-1.25 overflow-hidden fs-[13px] whitespace-nowrap'
  if (preview.kind === 'state') {
    const line = STATE_LINE[preview.state]
    return (
      <span className={`${base} ${TONE[line.tone]}`}>
        {line.seal !== null && <Sceau variant={line.seal} size={14} decorative />}
        <span className="truncate">{t(line.label)}</span>
      </span>
    )
  }
  const text =
    preview.kind === 'mine'
      ? isolate(preview.text)
      : preview.name === null
        ? preview.text
        : t('previewTheirs', { name: isolate(preview.name), text: isolate(preview.text) })
  return (
    <span
      // ADR 0048 décision 14 : derrière « Vous : », le texte garde sa teinte, non lus compris.
      className={`${base} ${preview.warning ? TONE.warning : unread && preview.kind !== 'mine' ? 'text-ink-2' : 'text-ink-3'}`}
    >
      <span dir="auto" className="truncate">
        {preview.kind === 'mine' && (
          // ADR 0048 décision 14 : « Vous : » a sa teinte ; un contact qui l'écrit ne l'imite pas.
          <>
            <span className="font-semibold text-ink-2">{t('previewYou')}</span>{' '}
          </>
        )}
        {text}
      </span>
    </span>
  )
}
