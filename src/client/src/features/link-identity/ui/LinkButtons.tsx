import { useMessages } from '@/shared/i18n'
import { linkIdentityMessages } from '../i18n'

/** ACC-04, Parametres-Ordinateur : « Lier » (bordé) d'un fournisseur non lié, « Délier » (discret) d'un lié. */
export function LinkButton({
  linked,
  disabled,
  onClick,
}: {
  readonly linked: boolean
  readonly disabled: boolean
  readonly onClick: () => void
}) {
  const t = useMessages(linkIdentityMessages)
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-9 flex-none rounded-[8px] px-3 text-[14px] font-semibold disabled:opacity-55 ${linked ? 'text-ink-2' : 'bg-surface text-ink inset-ring inset-ring-line-strong'}`}
    >
      {linked ? t('unlink') : t('link')}
    </button>
  )
}
