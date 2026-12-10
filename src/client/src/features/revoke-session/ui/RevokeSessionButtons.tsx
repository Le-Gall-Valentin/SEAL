import { useMessages } from '@/shared/i18n'
import { revokeSessionMessages } from '../i18n'

/** AUTH-54 : « Révoquer » d'une autre session, nommée pour les lecteurs d'écran. */
export function RevokeSessionButton({
  label,
  disabled,
  onRevoke,
}: {
  readonly label: string
  readonly disabled: boolean
  readonly onRevoke: () => void
}) {
  const t = useMessages(revokeSessionMessages)
  return (
    <button
      type="button"
      aria-label={t('revokeLabel', { label })}
      disabled={disabled}
      onClick={onRevoke}
      className="min-h-11 flex-none rounded-[8px] px-3 text-[14px] font-semibold text-ink-2 disabled:opacity-55"
    >
      {t('revoke')}
    </button>
  )
}

/** AUTH-54 : « Déconnecter les autres sessions », en --danger. */
export function RevokeOthersButton({
  disabled,
  onRevoke,
}: {
  readonly disabled: boolean
  readonly onRevoke: () => void
}) {
  const t = useMessages(revokeSessionMessages)
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onRevoke}
      className="-ml-1 inline-flex min-h-11 items-center gap-2 self-start rounded-[10px] pr-3 pl-2.5 text-[14px] font-semibold text-danger disabled:opacity-55"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M14 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H14M10 12h10M16.5 8.5L20 12l-3.5 3.5" />
      </svg>
      {t('revokeOthers')}
    </button>
  )
}
