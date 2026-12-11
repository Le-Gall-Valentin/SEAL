import { useId, useRef } from 'react'
import { useDateFormat, useMessages } from '@/shared/i18n'
import { FormAlert, LoadErrorState } from '@/shared/ui'
import { blockUserMessages } from '../i18n'
import { useBlockedUsers, useUnblockUser } from '../model/useBlocks'

interface BlockedUsersCardProps {
  readonly headingLevel: 2 | 3
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }

/** FRD-12, ADR 0056 (point 5) : « Utilisateurs bloqués », une ligne par compte avec sa date et « Débloquer ». */
export function BlockedUsersCard({ headingLevel }: BlockedUsersCardProps) {
  const t = useMessages(blockUserMessages)
  const id = useId()
  const blocked = useBlockedUsers()
  const title = useRef<HTMLHeadingElement>(null)
  // WCAG 2.4.3 : la ligne débloquée, qui avait le focus, disparaît ; il passe au titre de la carte.
  const unblocking = useUnblockUser(() => {
    title.current?.focus()
  })
  // ACC-05 : dates dans la langue de l'interface.
  const date = useDateFormat(DATE_OPTIONS)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <Heading
          ref={title}
          id={id}
          tabIndex={-1}
          className="m-0 text-[16px] font-bold outline-none"
        >
          {t('blockedTitle')}
        </Heading>
        <p className="m-0 text-[13px] leading-[1.4] text-ink-3">{t('blockedText')}</p>
      </div>
      <FormAlert failure={unblocking.formFailure} />
      {blocked.isError ? (
        <LoadErrorState
          heading={headingLevel === 2 ? 'h3' : 'h4'}
          onRetry={() => {
            void blocked.refetch()
          }}
        />
      ) : blocked.data?.length === 0 ? (
        <p className="m-0 text-[14px] text-ink-3">{t('none')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {blocked.data?.map((user) => (
            <li
              key={user.userId}
              className="flex items-center gap-3 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-mono text-[14px]">@{user.username}</span>
                <time dateTime={user.blockedAt.toISOString()} className="text-[12.5px] text-ink-3">
                  {date.format(user.blockedAt)}
                </time>
              </span>
              <button
                type="button"
                aria-label={t('unblockNamed', { username: user.username })}
                disabled={unblocking.isPending(user.userId)}
                onClick={() => {
                  unblocking.unblock(user.userId)
                }}
                className="min-h-11 rounded-[10px] px-3.5 text-[14px] font-semibold text-accent-text inset-ring inset-ring-line-strong disabled:opacity-55"
              >
                {t('unblock')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
