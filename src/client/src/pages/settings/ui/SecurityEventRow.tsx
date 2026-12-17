import {
  describeSecurityEvent,
  eventDateLabel,
  type SecurityEvent,
  type SecurityEventIcon,
  useSecurityEventLabel,
} from '@/entities/security-event'
import { sessionLabel } from '@/entities/account-session'
import { useDateStyle } from '@/shared/i18n'
import { GlobeIcon } from './icons'

/** Les cinq pictogrammes de la carte (Parametres-Tablette, ADR 0058). */
function EventIcon({ icon }: { readonly icon: SecurityEventIcon }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icon === 'entry' && (
        <path d="M10 4.5h7.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H10M4 12h10M10.5 8.5L14 12l-3.5 3.5" />
      )}
      {icon === 'refusal' && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </>
      )}
      {icon === 'shield' && (
        <>
          <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z" />
          <path d="M8.8 12.2l2.2 2.2 4.3-4.4" />
        </>
      )}
      {icon === 'key' && (
        <>
          <circle cx="8" cy="15" r="4" />
          <path d="M11 12l8.5-8.5M16.5 6.5L19 9M14 9l2 2" />
        </>
      )}
      {icon === 'lock' && (
        <>
          <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
          <path d="M8 10.5v-3a4 4 0 0 1 8 0v3" />
        </>
      )}
    </svg>
  )
}

/**
 * ACC-08, Parametres-Tablette : un événement du journal. Libellé et date, puis l'appareil et l'adresse tronquée ; sans
 * l'un ni l'autre, la seconde ligne disparaît (ADR 0058). Texte brut seulement (SEC-02).
 */
export function SecurityEventRow({ event }: { readonly event: SecurityEvent }) {
  const labelOf = useSecurityEventLabel()
  const style = useDateStyle()
  const description = describeSecurityEvent(event)
  const label = labelOf(description)
  const device = sessionLabel(event.browser, event.os)
  return (
    <li className="box-border flex min-h-14 items-center gap-3 rounded-[14px] px-3 py-2.5 inset-ring inset-ring-line">
      <span
        aria-hidden="true"
        className={`grid size-9 flex-none place-items-center rounded-[10px] bg-sunken inset-ring inset-ring-line ${description.danger ? 'text-danger' : 'text-ink-2'}`}
      >
        <EventIcon icon={description.icon} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.75">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span
            className={`text-[14.5px] font-semibold ${description.danger ? 'text-danger' : ''}`}
          >
            {label}
          </span>
          <time dateTime={event.occurredAt.toISOString()} className="text-[12.5px] text-ink-3">
            {eventDateLabel(event.occurredAt, style)}
          </time>
        </span>
        {(device !== null || event.ipPrefix !== null) && (
          <span className="flex flex-wrap items-center gap-1.25 text-[13px] text-ink-3">
            {device}
            {device !== null && event.ipPrefix !== null && ' · '}
            {event.ipPrefix !== null && (
              <>
                <GlobeIcon />
                <span className="font-mono text-[12px]">{event.ipPrefix}</span>
              </>
            )}
          </span>
        )}
      </span>
    </li>
  )
}
