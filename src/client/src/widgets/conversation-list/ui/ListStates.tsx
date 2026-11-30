import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { CrossIcon, Phoque, PlusIcon } from '@/shared/ui'
import { conversationListMessages } from '../i18n'

// Cartes d'Etats, comme celles d'Amis (ADR 0038, point 9).
const STATE = 'flex flex-col items-center px-5.5 pt-8 pb-6 text-center'
const STATE_TITLE = 'm-0 mt-3 text-[18px] font-bold tracking-[-0.01em]'
const STATE_TEXT = 'm-0 mt-1.5 max-w-65 text-[14px] leading-[1.45] text-pretty text-ink-2'
const STATE_BUTTON =
  'mt-4 inline-flex h-11 items-center gap-2 rounded-[10px] pr-4 pl-3 text-[14.5px] font-semibold'

/** Maquette Etats : aucune conversation, la mascotte invite à en commencer une. */
export function EmptyState({ onNew }: { readonly onNew: () => void }) {
  const t = useMessages(conversationListMessages)
  return (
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
  )
}

/** Maquette Etats : aucun résultat pour la recherche (CNV-10). */
export function NoMatchState({
  query,
  onClear,
}: {
  readonly query: string
  readonly onClear: () => void
}) {
  const t = useMessages(conversationListMessages)
  return (
    <div className={STATE}>
      <Phoque variant="searching" size={96} />
      <h2 className={STATE_TITLE}>{t('noMatchTitle')}</h2>
      <p className={`${STATE_TEXT} wrap-anywhere`}>{t('noMatch', { query: isolate(query) })}</p>
      <button
        type="button"
        onClick={onClear}
        className={`${STATE_BUTTON} bg-surface text-ink inset-ring inset-ring-line-strong`}
      >
        <CrossIcon size={18} strokeWidth={1.8} />
        {t('clearSearch')}
      </button>
    </div>
  )
}
