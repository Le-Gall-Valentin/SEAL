import { useMessages } from '@/shared/i18n'
import { conversationPanelMessages } from '../i18n'
import { ThreadSkeleton } from './ThreadSkeleton'

/** Maquette Etats : squelette du panneau, sans scintillement quand les animations sont réduites. */
export function ConversationPanelSkeleton() {
  const t = useMessages(conversationPanelMessages)
  const block = 'bg-sunken motion-safe:animate-pulse'
  return (
    <div role="img" aria-label={t('loading')} className="flex min-h-0 flex-1 flex-col bg-surface">
      <div className="flex h-14 flex-none items-center gap-3 border-b border-line px-4">
        <span className={`size-8.5 flex-none rounded-full ${block}`} />
        <span className="flex flex-col gap-1.75">
          <span className={`h-2.75 w-35 rounded-md ${block}`} />
          <span className={`h-2.25 w-22.5 rounded-md ${block}`} />
        </span>
        <span className="flex-1" />
        <span className={`h-6.5 w-23 rounded-full ${block}`} />
      </div>
      <ThreadSkeleton />
    </div>
  )
}
