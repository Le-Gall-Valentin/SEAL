import { type Ref, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  type Conversation,
  ConversationAvatar,
  matchConversation,
  memberFirstName,
  titleOf,
  useConversations,
} from '@/entities/conversation'
import {
  listTime,
  type MessageView,
  type PreviewState,
  previewOf,
  useConversationPreviews,
} from '@/entities/message'
import { conversationPath } from '@/shared/config'
import { useMessages } from '@/shared/i18n'
import { isolate, useNow } from '@/shared/lib'
import { CrossIcon, LoadErrorState, Phoque, PlusIcon, Sceau, SearchIcon } from '@/shared/ui'
import { conversationListMessages } from '../i18n'

/** Ordinateur (dès 1024 px), tablette (dès 640 px) ou téléphone. */
export type ListVariant = 'large' | 'medium' | 'small'

interface ConversationListProps {
  /** Compte de la session : nomme une directe par son interlocuteur. */
  readonly me: string
  readonly selectedId: string | null
  readonly onNew: () => void
  readonly variant: ListVariant
  /** Titre « Conversations », qui reçoit le focus quand la conversation ouverte disparaît (WCAG 2.4.3). */
  readonly titleRef?: Ref<HTMLHeadingElement> | undefined
}

/** SEC-01 : saisie de recherche bornée, comme celle d'Amis (ADR 0038, point 6). */
const SEARCH_MAX_LENGTH = 64
// Cartes d'Etats, comme celles d'Amis (ADR 0038, point 9).
const STATE = 'flex flex-col items-center px-5.5 pt-8 pb-6 text-center'
const STATE_TITLE = 'm-0 mt-3 text-[18px] font-bold tracking-[-0.01em]'
const STATE_TEXT = 'm-0 mt-1.5 max-w-65 text-[14px] leading-[1.45] text-pretty text-ink-2'
const STATE_BUTTON =
  'mt-4 inline-flex h-11 items-center gap-2 rounded-[10px] pr-4 pl-3 text-[14.5px] font-semibold'

/** CNV-04 : les heures relatives de la liste (« 25 min ») avancent seules, à la minute. */
const MINUTE_MS = 60_000

/**
 * CNV-04, CNV-10 : liste des conversations de Conv-Ordinateur, Conv-Tablette et Conv-Telephone-Liste, triée par
 * activité. Chaque ligne mène à `/?conversation={id}` (ADR 0041, point 1) et montre l'aperçu déchiffré du dernier
 * message, son heure et les non-lus (ADR 0048, décision 6) ; la recherche porte sur les noms, côté client.
 */
export function ConversationList({
  me,
  selectedId,
  onNew,
  variant,
  titleRef,
}: ConversationListProps) {
  const t = useMessages(conversationListMessages)
  const conversations = useConversations()
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const searchLabel = variant === 'medium' ? t('searchShort') : t('search')
  // WCAG 4.1.2 : une directe sans interlocuteur n'a pas de nom ; le serveur l'exclut déjà (ADR 0039, point 6).
  const loaded = conversations.data?.filter(
    (conversation) => titleOf(conversation, me) !== undefined,
  )
  const shown = loaded?.filter((conversation) => matchConversation(conversation, me, query))
  const previews = useConversationPreviews(loaded ?? NO_CONVERSATIONS, me)
  const now = useNow(MINUTE_MS)

  return (
    <section aria-label={t('list')} className="flex min-h-0 flex-1 flex-col">
      <div className={`flex flex-col gap-3 pt-4 pb-3 ${variant === 'medium' ? 'px-3.5' : 'px-4'}`}>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h1
            ref={titleRef}
            tabIndex={-1}
            className={`m-0 font-bold tracking-[-0.025em] outline-none ${variant === 'small' ? 'text-[26px]' : 'text-[20px]'}`}
          >
            {t('title')}
          </h1>
          {variant === 'large' ? (
            <button
              type="button"
              aria-label={t('newConversation')}
              onClick={onNew}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
            >
              <PlusIcon size={16} />
              {t('newShort')}
            </button>
          ) : (
            <button
              type="button"
              aria-label={t('newConversation')}
              onClick={onNew}
              className="grid size-11 place-items-center rounded-full bg-accent text-on-accent hover:bg-accent-hover"
            >
              <PlusIcon size={20} />
            </button>
          )}
        </div>
        <label
          className={`flex items-center gap-2 rounded-[10px] bg-sunken px-3 text-ink-3 inset-ring inset-ring-line focus-within:ring-3 focus-within:ring-focus-glow focus-within:inset-ring-accent ${variant === 'large' ? 'h-10' : 'h-11'}`}
        >
          <SearchIcon className="flex-none" />
          <input
            ref={searchRef}
            type="search"
            maxLength={SEARCH_MAX_LENGTH}
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
          />
        </label>
      </div>
      {loaded === undefined ? (
        conversations.isError ? (
          <div className="px-4 py-6">
            <LoadErrorState
              heading="h2"
              onRetry={() => {
                void conversations.refetch()
              }}
            />
          </div>
        ) : (
          <ListSkeleton label={t('loading')} />
        )
      ) : loaded.length === 0 ? (
        <div className={STATE}>
          <Phoque variant="sleeping" size={96} />
          <h2 className={STATE_TITLE}>{t('emptyTitle')}</h2>
          <p className={STATE_TEXT}>{t('emptyText')}</p>
          <button
            type="button"
            onClick={onNew}
            className={`${STATE_BUTTON} bg-accent text-on-accent hover:bg-accent-hover`}
          >
            <PlusIcon />
            {t('newConversation')}
          </button>
        </div>
      ) : shown?.length === 0 ? (
        <div className={STATE}>
          <Phoque variant="searching" size={96} />
          <h2 className={STATE_TITLE}>{t('noMatchTitle')}</h2>
          <p className={`${STATE_TEXT} wrap-anywhere`}>{t('noMatch', { query: isolate(query) })}</p>
          <button
            type="button"
            onClick={() => {
              setQuery('')
              // WCAG 2.4.3 : le bouton disparaît avec l'état « Aucun résultat » ; le focus revient à la recherche.
              searchRef.current?.focus()
            }}
            className={`${STATE_BUTTON} bg-surface text-ink inset-ring inset-ring-line-strong`}
          >
            <CrossIcon size={18} strokeWidth={1.8} />
            {t('clearSearch')}
          </button>
        </div>
      ) : (
        <ul className="m-0 flex min-h-0 list-none flex-col overflow-y-auto px-2 pt-0.5 pb-4">
          {shown?.map((conversation) => (
            <Row
              key={conversation.id}
              conversation={conversation}
              me={me}
              selected={conversation.id === selectedId}
              preview={previews.get(conversation.id)}
              now={now}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

const NO_CONVERSATIONS: readonly Conversation[] = []

/** CNV-04 : nombre affiché sur la pastille des non-lus, plafonné à « 99+ ». */
function badgeOf(count: number): string {
  return count > 99 ? '99+' : String(count)
}

function Row({
  conversation,
  me,
  selected,
  preview,
  now,
}: {
  readonly conversation: Conversation
  readonly me: string
  readonly selected: boolean
  readonly preview: MessageView | undefined
  readonly now: number
}) {
  const unread = conversation.unreadCount > 0
  const at = conversation.lastEnvelope?.serverReceivedAt
  return (
    <li>
      <Link
        to={conversationPath(conversation.id)}
        aria-current={selected ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-[14px] px-2.5 py-3 text-ink no-underline ${
          selected ? 'bg-accent-soft' : 'hover:bg-sunken'
        }`}
      >
        <ConversationAvatar conversation={conversation} me={me} size={44} onAccent={selected} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span
              className={`min-w-0 flex-1 truncate text-[15px] ${unread ? 'font-bold' : 'font-semibold'}`}
            >
              {titleOf(conversation, me) ?? ''}
            </span>
            {at !== undefined && (
              <span
                className={`flex-none text-[12px] ${unread ? 'font-semibold text-accent-text' : 'text-ink-3'}`}
              >
                {listTime(at, now)}
              </span>
            )}
          </span>
          {(preview !== undefined || unread) && (
            <span className="flex items-center gap-2">
              {preview === undefined ? (
                <span className="flex-1" />
              ) : (
                <PreviewLine conversation={conversation} me={me} view={preview} unread={unread} />
              )}
              {unread && (
                <span className="grid h-5 min-w-5 flex-none place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-on-accent">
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
  const preview = previewOf(view, me, group, (userId) => memberFirstName(conversation, userId))
  const base =
    'flex min-w-0 flex-1 items-center gap-1.25 overflow-hidden text-[13px] whitespace-nowrap'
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
      ? t('previewMine', { text: isolate(preview.text) })
      : preview.name === null
        ? preview.text
        : t('previewTheirs', { name: isolate(preview.name), text: isolate(preview.text) })
  return (
    <span
      className={`${base} ${preview.warning ? TONE.warning : unread ? 'text-ink-2' : 'text-ink-3'}`}
    >
      <span dir="auto" className="truncate">
        {text}
      </span>
    </span>
  )
}

/** Lignes du squelette d'Etats : largeur du nom, de l'aperçu et de l'heure. */
const SKELETON_ROWS = [
  { name: 'w-[52%]', preview: 'w-[84%]', time: 'w-8' },
  { name: 'w-[38%]', preview: 'w-[72%]', time: 'w-6.5' },
  { name: 'w-[60%]', preview: 'w-[66%]', time: 'w-7.5' },
] as const

/** Etats : squelette de la liste, sans scintillement quand les animations sont réduites. */
function ListSkeleton({ label }: { readonly label: string }) {
  const block = 'rounded-md bg-sunken motion-safe:animate-pulse'
  return (
    <div role="img" aria-label={label} className="flex flex-col gap-2 px-3 py-0.5">
      {SKELETON_ROWS.map((row) => (
        <div key={row.name} className="flex h-14 flex-none items-center gap-3 px-1.5">
          <span className="size-10 flex-none rounded-full bg-sunken motion-safe:animate-pulse" />
          <span className="flex flex-1 flex-col gap-2">
            <span className={`h-2.75 ${row.name} ${block}`} />
            <span className={`h-2.25 ${row.preview} ${block}`} />
          </span>
          <span className={`mt-3.75 h-2.25 flex-none self-start ${row.time} ${block}`} />
        </div>
      ))}
    </div>
  )
}
