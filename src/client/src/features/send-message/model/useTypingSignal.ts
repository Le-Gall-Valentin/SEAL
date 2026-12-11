import { useCallback, useRef } from 'react'
import { useCurrentPrivacy } from '@/entities/preferences'
import { useClock } from '@/shared/lib'
import { useSendMessageApi } from './sendMessagePort'

/** CNV-09 : au plus une trame `typing` toutes les 3 secondes. */
export const TYPING_INTERVAL_MS = 3_000

/**
 * CNV-09, ADR 0056 (décision 7) : signale la frappe dans la conversation, au plus toutes les 3 secondes, seulement si
 * la préférence l'autorise (ACC-06 ; échec fermé tant qu'elle n'est pas lue). Rien n'est stocké ; un envoi en échec
 * (hors ligne) est oublié.
 */
export function useTypingSignal(conversationId: string): () => void {
  const api = useSendMessageApi()
  const clock = useClock()
  const allowed = useCurrentPrivacy()?.typingIndicators === true
  const last = useRef(Number.NEGATIVE_INFINITY)
  return useCallback(() => {
    const now = clock.now()
    if (!allowed || now - last.current < TYPING_INTERVAL_MS) {
      return
    }
    last.current = now
    api.typing(conversationId).catch(() => undefined)
  }, [allowed, api, clock, conversationId])
}
