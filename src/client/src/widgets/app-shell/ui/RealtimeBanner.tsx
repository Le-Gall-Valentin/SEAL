import type { RealtimeStatus } from '@/entities/session'
import { useMessages } from '@/shared/i18n'
import { appShellMessages } from '../i18n'

const BANNER =
  'flex h-10 items-center justify-center gap-2 rounded-[10px] px-3 text-center text-[13.5px] font-medium'

/**
 * TRN-15, ADR 0044 (décision 6), maquette Etats « Connexion temps réel » : bandeau discret en haut de l'écran.
 * « Reconnexion… » pendant une coupure, « Connexion rétablie » ensuite, effacé seul. « Hors ligne » (MSG-10, ADR 0056
 * décision 8) l'emporte, navigateur hors ligne ou message en attente. La région reste présente pour que l'annonce
 * soit lue (WCAG 4.1.3).
 */
export function RealtimeBanner({
  status,
  offline,
}: {
  readonly status: RealtimeStatus
  readonly offline: boolean
}) {
  const t = useMessages(appShellMessages)
  return (
    <div role="status" className={status === 'live' && !offline ? 'contents' : 'px-4 pt-2'}>
      {offline && (
        <div className={`${BANNER} bg-warning-soft text-ink inset-ring inset-ring-warning-line`}>
          <OfflineIcon />
          {t('offline')}
        </div>
      )}
      {!offline && status === 'cut' && (
        <div className={`${BANNER} bg-sunken text-ink-2 inset-ring inset-ring-line`}>
          <SpinnerIcon />
          {t('reconnecting')}
        </div>
      )}
      {!offline && status === 'restored' && (
        <div
          className={`${BANNER} bg-accent-soft text-accent-text inset-ring inset-ring-accent-line`}
        >
          <CheckIcon />
          {t('restored')}
        </div>
      )}
    </div>
  )
}

function OfflineIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none text-warning"
    >
      <path d="M5 12.6a10 10 0 0 1 4.1-2.4M14.6 10.1A10 10 0 0 1 19 12.6M1.8 9.2a15 15 0 0 1 4.6-3M10 4.6a15 15 0 0 1 12.2 4.6M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M3 3l18 18" />
    </svg>
  )
}

function SpinnerIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      className="flex-none motion-safe:animate-spin"
    >
      <circle cx="12" cy="12" r="8" opacity="0.25" />
      <path d="M20 12a8 8 0 0 0-8-8" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}
