import { useId } from 'react'
import {
  type AccountSession,
  deviceKind,
  lastActivityOf,
  sessionLabel,
  useAccountSessions,
} from '@/entities/account-session'
import {
  RevokeOthersButton,
  RevokeSessionButton,
  useRevokeSession,
} from '@/features/revoke-session'
import { useMessages } from '@/shared/i18n'
import { isFormFailure, useNow } from '@/shared/lib'
import { FormAlert, LoadErrorState } from '@/shared/ui'
import { settingsMessages } from '../i18n'

const NOW_PERIOD_MS = 30_000

function DeviceIcon({ kind }: { readonly kind: 'phone' | 'desktop' }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'phone' ? (
        <>
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M11 18.5h2" />
        </>
      ) : (
        <>
          <rect x="3" y="4.5" width="18" height="12" rx="2" />
          <path d="M9 20h6M12 16.5V20" />
        </>
      )}
    </svg>
  )
}

function GlobeIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z" />
    </svg>
  )
}

function SessionRow({
  session,
  now,
  revoking,
  onRevoke,
}: {
  readonly session: AccountSession
  readonly now: number
  readonly revoking: boolean
  readonly onRevoke: () => void
}) {
  const t = useMessages(settingsMessages)
  const label = sessionLabel(session.browser, session.os) ?? t('unknownDevice')
  const activity = session.current
    ? { kind: 'now' as const }
    : lastActivityOf(session.lastActiveAt, now)
  return (
    <li
      className={`box-border flex min-h-16 items-center gap-3 rounded-[14px] py-3 pl-3 ${session.current ? 'bg-accent-soft pr-3 inset-ring inset-ring-accent-line' : 'pr-1.5 inset-ring inset-ring-line'}`}
    >
      <span
        className={`grid size-10 flex-none place-items-center rounded-[10px] ${session.current ? 'bg-accent text-on-accent' : 'bg-sunken text-ink-2 inset-ring inset-ring-line'}`}
      >
        <DeviceIcon kind={deviceKind(session.os)} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.75">
        <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
          {label}
          {session.current && (
            <span className="inline-flex h-5.5 items-center gap-1.25 rounded-full bg-accent-soft-2 px-2 text-[12px] font-semibold text-accent-text inset-ring inset-ring-accent-line">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              {t('thisSession')}
            </span>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-1.25 text-[13px] text-ink-3">
          {session.ip !== null && (
            <>
              <GlobeIcon />
              <span className="font-mono text-[12px]">{session.ip}</span>
              {' · '}
            </>
          )}
          {activity.kind === 'now'
            ? t('activeNow')
            : t('lastActivity', { minutes: activity.minutes })}
        </span>
      </span>
      {!session.current && (
        <RevokeSessionButton label={label} disabled={revoking} onRevoke={onRevoke} />
      )}
    </li>
  )
}

/**
 * AUTH-54, ADR 0055, Parametres-Tablette : carte « Sessions actives ». La session courante d'abord, sans bouton ; les
 * autres se révoquent une à une, ou ensemble.
 */
export function SessionsCard({ headingLevel }: { readonly headingLevel: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const t = useMessages(settingsMessages)
  const id = useId()
  const sessions = useAccountSessions()
  const revocation = useRevokeSession()
  const now = useNow(NOW_PERIOD_MS)
  const list =
    sessions.data === undefined
      ? []
      : [...sessions.data].sort((a, b) => Number(b.current) - Number(a.current))
  return (
    <section
      aria-labelledby={`${id}-titre`}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <Heading id={`${id}-titre`} className="m-0 text-[16px] font-bold">
          {t('sessionsTitle')}
        </Heading>
        <p className="m-0 text-[13px] leading-[1.4] text-ink-3">{t('sessionsText')}</p>
      </div>
      {revocation.failure !== null && (
        <FormAlert
          failure={isFormFailure(revocation.failure) ? revocation.failure : { kind: 'unexpected' }}
        />
      )}
      {sessions.isError && sessions.data === undefined && (
        <LoadErrorState
          heading={headingLevel === 2 ? 'h3' : 'h4'}
          onRetry={() => {
            void sessions.refetch()
          }}
        />
      )}
      {list.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {list.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              now={now}
              revoking={revocation.pending}
              onRevoke={() => {
                revocation.revoke(session.id)
              }}
            />
          ))}
        </ul>
      )}
      {list.some((session) => !session.current) && (
        <RevokeOthersButton disabled={revocation.pending} onRevoke={revocation.revokeOthers} />
      )}
    </section>
  )
}
