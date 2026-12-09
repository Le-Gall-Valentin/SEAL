import { useId } from 'react'
import { USERNAME_MAX_LENGTH } from '@/entities/account'
import { useMessages } from '@/shared/i18n'
import { deleteAccountMessages } from '../i18n'
import { CheckIcon } from './TrashIcon'

/** ACC-07, Dialogue-Suppression : identifiant ressaisi, précédé de « @ », coché et annoncé une fois confirmé. */
export function ConfirmUsernameField({
  username,
  value,
  onChange,
  confirmed,
  disabled,
}: {
  readonly username: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly confirmed: boolean
  readonly disabled: boolean
}) {
  const t = useMessages(deleteAccountMessages)
  const id = useId()
  const stateId = `${id}-etat`
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] leading-[1.4] font-semibold text-ink-2">
        {t('confirmLabel')} <span className="font-mono font-medium text-ink">{username}</span>
      </label>
      <div className="flex h-11 items-center gap-1.5 rounded-[10px] bg-surface px-3 inset-ring inset-ring-line-strong focus-within:ring-3 focus-within:ring-focus-glow focus-within:inset-ring-accent">
        <span aria-hidden="true" className="font-mono text-[15px] text-ink-3">
          @
        </span>
        <input
          id={id}
          value={value}
          autoComplete="off"
          maxLength={USERNAME_MAX_LENGTH}
          spellCheck={false}
          autoCapitalize="none"
          disabled={disabled}
          aria-describedby={stateId}
          className="min-w-0 flex-1 border-0 bg-transparent font-mono text-[15px] tracking-[0.01em] text-ink outline-none"
          onChange={(event) => {
            onChange(event.target.value)
          }}
        />
        {confirmed && (
          <span className="text-accent">
            <CheckIcon size={18} strokeWidth={2} />
          </span>
        )}
      </div>
      <span
        id={stateId}
        aria-live="polite"
        className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-text empty:hidden"
      >
        {confirmed && (
          <>
            <CheckIcon size={14} strokeWidth={2.2} />
            {t('confirmed')}
          </>
        )}
      </span>
    </div>
  )
}
