import { useId } from 'react'
import type { LockAfterMinutes } from '@/entities/preferences'
import { useMessages } from '@/shared/i18n'
import { FailureAlert, LoadErrorState } from '@/shared/ui'
import { preferencesMessages } from '../i18n'
import { useUpdatePreferences } from '../model/useUpdatePreferences'
import { ChevronDownIcon, LockIcon } from './icons'

const DELAYS: readonly LockAfterMinutes[] = [1, 5, 15]

function delayOf(value: string): LockAfterMinutes {
  return DELAYS.find((delay) => String(delay) === value) ?? 15
}

interface AutoLockCardProps {
  readonly headingLevel: 2 | 3
  /** « Verrouiller maintenant » : le verrou vit dans la coque, que l'écran fournit. */
  readonly onLockNow: () => void
}

/**
 * ACC-05, ADR 0056 (décision 4), Parametres-Tablette : carte « Verrouillage automatique », dernière de Sécurité. Le
 * délai ne se règle qu'une fois les préférences lues ; « Verrouiller maintenant » reste toujours disponible.
 */
export function AutoLockCard({ headingLevel, onLockNow }: AutoLockCardProps) {
  const t = useMessages(preferencesMessages)
  const { preferences, loadFailed, retry, change, failure } = useUpdatePreferences()
  const titleId = useId()
  const selectId = useId()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3.5 rounded-[18px] bg-surface p-4 inset-ring inset-ring-line sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <Heading id={titleId} className="m-0 text-[16px] font-bold">
          {t('autoLock')}
        </Heading>
        <p className="m-0 text-[13px] leading-[1.4] text-ink-3">{t('autoLockText')}</p>
      </div>
      {failure !== null && <FailureAlert failure={failure} />}
      {loadFailed && <LoadErrorState heading={headingLevel === 2 ? 'h3' : 'h4'} onRetry={retry} />}
      {/* Téléphone : le sélecteur puis le bouton, l'un sous l'autre ; côte à côte dès sm. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        {preferences !== undefined && (
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor={selectId} className="text-[13px] font-semibold text-ink-2">
              {t('lockAfter')}
            </label>
            <div className="relative">
              <select
                id={selectId}
                value={String(preferences.lockAfterMinutes)}
                onChange={(event) => {
                  change({ lockAfterMinutes: delayOf(event.target.value) })
                }}
                className="h-11 w-full appearance-none rounded-[10px] bg-surface pr-10 pl-3 font-sans text-[15px] text-ink inset-ring inset-ring-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {DELAYS.map((delay) => (
                  <option key={delay} value={String(delay)}>
                    {delay === 1 ? t('oneMinute') : t('minutes', { count: String(delay) })}
                  </option>
                ))}
              </select>
              <ChevronDownIcon />
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onLockNow}
          className="inline-flex h-11 flex-none items-center gap-2 self-start rounded-[10px] bg-surface pr-3.5 pl-3 text-[14.5px] font-semibold text-ink inset-ring inset-ring-line-strong sm:self-auto"
        >
          <LockIcon />
          {t('lockNow')}
        </button>
      </div>
    </section>
  )
}
