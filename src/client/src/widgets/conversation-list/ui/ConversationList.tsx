import { type Ref, useMemo, useRef, useState } from 'react'
import {
  type Conversation,
  matchConversation,
  hasTitle,
  sendsReadState,
  useConversations,
} from '@/entities/conversation'
import { useConversationPreviews } from '@/entities/message'
import { usePreviewReceipts } from '@/features/send-receipts'
import { useMessages } from '@/shared/i18n'
import { useNow } from '@/shared/lib'
import { LoadErrorState, PlusIcon, SearchIcon } from '@/shared/ui'
import { conversationListMessages } from '../i18n'
import { ConversationRow } from './ConversationRow'
import { EmptyState, NoMatchState } from './ListStates'
import { ListSkeleton } from './ListSkeleton'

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
  // Mémorisée : la recherche et l'heure ne relancent pas les aperçus.
  const data = conversations.data
  const loaded = useMemo(
    () => data?.filter((conversation) => hasTitle(conversation, me)),
    [data, me],
  )
  const shown = loaded?.filter((conversation) => matchConversation(conversation, me, query))
  const previews = useConversationPreviews(loaded ?? NO_CONVERSATIONS, me)
  // NR-04, ADR 0049 (décision 17) : chaque aperçu vérifié reçoit son DELIVERED, sans attendre l'ouverture du fil ;
  // CNV-07 : jamais celui d'un groupe quitté, que le serveur refuse (ADR 0056, décisions 9 et 24).
  const deliverable = useMemo(() => {
    const silent = new Set(
      (loaded ?? NO_CONVERSATIONS)
        .filter((conversation) => !sendsReadState(conversation))
        .map((conversation) => conversation.id),
    )
    return silent.size === 0
      ? previews
      : new Map([...previews].filter(([conversationId]) => !silent.has(conversationId)))
  }, [loaded, previews])
  usePreviewReceipts(deliverable, me)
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
        <EmptyState onNew={onNew} />
      ) : shown?.length === 0 ? (
        <NoMatchState
          query={query}
          onClear={() => {
            setQuery('')
            // WCAG 2.4.3 : le bouton disparaît avec l'état « Aucun résultat » ; le focus revient à la recherche.
            searchRef.current?.focus()
          }}
        />
      ) : (
        <ul className="m-0 flex min-h-0 list-none flex-col overflow-y-auto px-2 pt-0.5 pb-4">
          {shown?.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              me={me}
              selected={conversation.id === selectedId}
              fromList={selectedId === null}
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
