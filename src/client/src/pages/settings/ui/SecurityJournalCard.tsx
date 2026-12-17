import { useId } from 'react'
import { useSecurityEvents } from '@/entities/security-event'
import { useMessages } from '@/shared/i18n'
import { settingsMessages } from '../i18n'
import { SecurityEventRow } from './SecurityEventRow'

/**
 * Etats-Journal : l'erreur de chargement, avec « Réessayer » dans l'alerte, inactif pendant la relecture pour qu'un
 * double clic n'envoie pas deux requêtes.
 */
function JournalError({ onRetry, busy }: { readonly onRetry: () => void; readonly busy: boolean }) {
  const t = useMessages(settingsMessages)
  return (
    <div
      role="alert"
      className="flex items-center gap-2.5 rounded-[14px] border border-danger-line bg-danger-soft px-3.5 py-3 text-[13px] leading-[1.4] text-danger"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="flex-none"
      >
        <path d="M10.3 4.6a2 2 0 0 1 3.4 0l7.3 12.6a2 2 0 0 1-1.7 3H4.7a2 2 0 0 1-1.7-3z" />
        <path d="M12 9.5v4.2M12 16.8h.01" />
      </svg>
      <span className="min-w-0 flex-1">{t('journalError')}</span>
      <button
        type="button"
        disabled={busy}
        className="-my-2.5 -mr-2 min-h-11 flex-none rounded-[8px] bg-transparent px-3 font-sans text-[14px] font-semibold text-danger disabled:text-ink-3"
        onClick={onRetry}
      >
        {t('journalRetry')}
      </button>
    </div>
  )
}

/**
 * ACC-08, ADR 0058, Parametres-Tablette et Etats-Journal : carte « Journal de sécurité ». Les 20 derniers événements
 * du compte, puis la suite à la demande ; la fin du journal rappelle la conservation de 90 jours (DATA-06).
 */
export function SecurityJournalCard({ headingLevel }: { readonly headingLevel: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const t = useMessages(settingsMessages)
  const id = useId()
  const journal = useSecurityEvents()
  const events = journal.data?.pages.flatMap((page) => page.items) ?? []
  const nextFailed = journal.isFetchNextPageError
  return (
    <section
      aria-labelledby={`${id}-titre`}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <Heading id={`${id}-titre`} className="m-0 text-[16px] font-bold">
          {t('journalTitle')}
        </Heading>
        <p className="m-0 text-[13px] leading-[1.4] text-ink-3">{t('journalText')}</p>
      </div>
      {journal.isPending && (
        <p role="status" className="m-0 text-[13.5px] text-ink-3">
          {t('journalLoading')}
        </p>
      )}
      {journal.isError && journal.data === undefined && (
        <JournalError
          busy={journal.isFetching}
          onRetry={() => {
            void journal.refetch()
          }}
        />
      )}
      {journal.isSuccess && events.length === 0 && (
        <p className="m-0 rounded-[14px] bg-sunken p-4 text-[13.5px] text-ink-2 inset-ring inset-ring-line">
          {t('journalEmpty')}
        </p>
      )}
      {events.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {events.map((event) => (
            <SecurityEventRow key={event.id} event={event} />
          ))}
        </ul>
      )}
      {nextFailed && (
        <JournalError
          busy={journal.isFetchingNextPage}
          onRetry={() => {
            void journal.fetchNextPage()
          }}
        />
      )}
      {journal.hasNextPage && !nextFailed && (
        <button
          type="button"
          disabled={journal.isFetchingNextPage}
          className="-ml-1 min-h-11 self-start rounded-[10px] bg-transparent px-3 font-sans text-[14px] font-semibold text-ink-2 disabled:text-ink-3"
          onClick={() => {
            void journal.fetchNextPage()
          }}
        >
          {journal.isFetchingNextPage ? t('journalMoreLoading') : t('journalMore')}
        </button>
      )}
      {events.length > 0 && !journal.hasNextPage && (
        <p className="m-0 text-[13px] text-ink-3">{t('journalEnd')}</p>
      )}
    </section>
  )
}
