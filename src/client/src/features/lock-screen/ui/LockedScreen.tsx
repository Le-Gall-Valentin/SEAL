import { type Ref, useId } from 'react'
import { useMessages } from '@/shared/i18n'
import { Phoque } from '@/shared/ui'
import { lockScreenMessages } from '../i18n'

/** ACC-05, ADR 0056 (décision 4) : le Phoque, « SEAL est verrouillé » et « Déverrouiller », seuls à l'écran. */
export function LockedScreen({
  onUnlock,
  unlockRef,
}: {
  readonly onUnlock: () => void
  /** Le bouton « Déverrouiller », pour y rendre le focus quand la ré-authentification se ferme. */
  readonly unlockRef?: Ref<HTMLButtonElement>
}) {
  const t = useMessages(lockScreenMessages)
  const titleId = useId()
  return (
    <main
      aria-labelledby={titleId}
      className="grid min-h-screen place-items-center bg-bg p-4 font-sans text-ink"
    >
      <div className="flex flex-col items-center px-5.5 pt-8 pb-6 text-center">
        <Phoque variant="sleeping" size={96} />
        <h1 id={titleId} className="m-0 mt-3 text-[18px] font-bold tracking-[-0.01em]">
          {t('title')}
        </h1>
        <p className="m-0 mt-1.5 max-w-65 text-[14px] leading-[1.45] text-pretty text-ink-2">
          {t('text')}
        </p>
        <button
          ref={unlockRef}
          type="button"
          onClick={onUnlock}
          className="mt-4 inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent px-4 text-[14.5px] font-semibold text-on-accent hover:bg-accent-hover"
        >
          {t('unlock')}
        </button>
      </div>
    </main>
  )
}
