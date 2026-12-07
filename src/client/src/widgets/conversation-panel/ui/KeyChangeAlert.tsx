import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { KeyIcon } from '@/shared/ui'
import { conversationPanelMessages } from '../i18n'

/**
 * KEY-51, ADR 0048 décision 11, maquette Conv-Ordinateur : en tête du fil, l'alerte d'un membre dont une nouvelle clé
 * attend l'acceptation, et « Comparer les empreintes » (KEY-52, ADR 0054 décision 6) quand il est encore membre.
 */
export function KeyChangeAlert({
  name,
  onCompare,
}: {
  readonly name: string
  readonly onCompare: (() => void) | undefined
}) {
  const t = useMessages(conversationPanelMessages)
  return (
    <div
      role="alert"
      className="mx-4 mt-3 flex flex-none gap-3 rounded-[14px] border border-warning-line bg-warning-soft px-3.5 py-3 text-[13px] leading-[1.4] text-ink-2"
    >
      <KeyIcon className="flex-none text-warning" />
      <div className="flex flex-col items-start gap-1">
        {t('keyReset', { name: isolate(name) })}
        {onCompare !== undefined && (
          <button
            type="button"
            onClick={onCompare}
            className="font-semibold text-warning underline"
          >
            {t('compare')}
          </button>
        )}
      </div>
    </div>
  )
}
