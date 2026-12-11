import { BubbleShell, THREAD_COLUMN_WIDTH, THREAD_GROUP_MARGIN } from '@/entities/message'
import { useMessages } from '@/shared/i18n'
import { sendMessageMessages } from '../i18n'
import type { QueuedMessage } from '../model/offlineQueue'
import { ComposerAlert } from './ComposerAlert'

/**
 * MSG-10, ADR 0056 (décision 8), maquette Etats-Securite « En attente d’envoi » : les messages de la file, en bulles
 * sortantes au bas du fil, marqués « En attente » ; un refus à la reprise montre sa raison sous la bulle (ADR 0048,
 * décision 2) jusqu'à ce que le composeur reprenne son texte (décision 27). Le texte ne quitte pas la mémoire (KEY-41).
 */
export function QueuedMessages({
  items,
  firstNameOf,
  variant,
}: {
  /** Les messages de la conversation dans la file (`useQueuedIn`). */
  readonly items: readonly QueuedMessage[]
  readonly firstNameOf: (userId: string) => string | undefined
  readonly variant: 'large' | 'medium' | 'small'
}) {
  const t = useMessages(sendMessageMessages)
  return items.map((item) => (
    <li key={item.localId} className={`${THREAD_GROUP_MARGIN[variant]} flex justify-end`}>
      <div className={`flex ${THREAD_COLUMN_WIDTH[variant]} min-w-0 flex-col items-end`}>
        <BubbleShell mine first last>
          <span dir="auto" className="break-words whitespace-pre-wrap">
            {item.body}
          </span>
          {item.failure === null && (
            <span className="mt-0.5 flex items-center justify-end gap-1.25 text-[11.5px] whitespace-nowrap text-ink-3">
              <ClockIcon />
              {t('queued')}
            </span>
          )}
        </BubbleShell>
        {item.failure !== null && (
          <ComposerAlert failure={item.failure} firstNameOf={firstNameOf} />
        )}
      </div>
    </li>
  ))
}

function ClockIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}
