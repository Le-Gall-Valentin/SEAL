import { useMessages } from '@/shared/i18n'
import { sendMessageMessages } from '../i18n'
import { type QueuedMessage, shownIn } from '../model/offlineQueue'
import { useOfflineQueue } from '../model/offlineQueueStore'
import { ComposerAlert } from './ComposerAlert'

/** Maquettes Conv-Ordinateur, Conv-Tablette, Conv-Telephone-Fil : marge des groupes (14, 12, 10 px), largeur des bulles. */
const MARGIN = { large: 'mt-3.5', medium: 'mt-3', small: 'mt-2.5' } as const
const WIDTH = {
  large: 'max-w-[min(80%,544px)]',
  medium: 'max-w-[82%]',
  small: 'max-w-[82%]',
} as const

/**
 * MSG-10, ADR 0056 (décision 8), maquette Etats-Securite « En attente d’envoi » : les messages de la file, en bulles
 * sortantes au bas du fil, marqués « En attente » ; un refus à la reprise montre sa raison sous la bulle (ADR 0048,
 * décision 2), sans reprise. Le texte ne quitte pas la mémoire (KEY-41).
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
    <li key={item.localId} className={`${MARGIN[variant]} flex justify-end`}>
      <div className={`flex ${WIDTH[variant]} min-w-0 flex-col items-end`}>
        <div className="relative max-w-full self-end bubble-edge">
          <div className="relative box-border max-w-full rounded-[16px_0_16px_16px] bg-bubble-out px-3 pt-2 pb-1.5 text-[15px] leading-[1.42] bubble-clip-out">
            <span aria-hidden="true" className="absolute top-0 right-0 size-2.75 bubble-fold-out" />
            <span dir="auto" className="break-words whitespace-pre-wrap">
              {item.body}
            </span>
            {item.failure === null && (
              <span className="mt-0.5 flex items-center justify-end gap-1.25 text-[11.5px] whitespace-nowrap text-ink-3">
                <ClockIcon />
                {t('queued')}
              </span>
            )}
          </div>
        </div>
        {item.failure !== null && (
          <ComposerAlert failure={item.failure} firstNameOf={firstNameOf} />
        )}
      </div>
    </li>
  ))
}

/** MSG-10 : ce que le fil de la conversation montre de la file, en attente ou en échec. */
export function useQueuedIn(conversationId: string): readonly QueuedMessage[] {
  const { items } = useOfflineQueue()
  return shownIn(items, conversationId)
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
