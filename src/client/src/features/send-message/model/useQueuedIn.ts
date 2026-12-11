import { useCallback } from 'react'
import { failedIn, type QueuedMessage, shownIn } from './offlineQueue'
import { useOfflineQueue } from './offlineQueueStore'

/** MSG-10 : ce que le fil de la conversation montre de la file, en attente ou en échec. */
export function useQueuedIn(conversationId: string): readonly QueuedMessage[] {
  const { items } = useOfflineQueue()
  return shownIn(items, conversationId)
}

/**
 * ADR 0056 (décision 27) : le plus ancien message refusé de la conversation, à reprendre dans son composeur, et ce qui
 * le retire de la file une fois repris.
 */
export function useRestoredDraft(conversationId: string): {
  readonly restore: QueuedMessage | undefined
  readonly onRestored: (localId: string) => void
} {
  const { items, discard } = useOfflineQueue()
  const onRestored = useCallback(
    (localId: string) => {
      discard(localId)
    },
    [discard],
  )
  return { restore: failedIn(items, conversationId), onRestored }
}
