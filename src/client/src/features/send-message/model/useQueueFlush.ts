import { useEffect, useRef, useState } from 'react'
import { waitingIn } from './offlineQueue'
import { useOfflineQueue } from './offlineQueueStore'
import type { SendResult } from './sendMessage'

/**
 * MSG-10, ADR 0056 (décision 8) : en ligne, les messages en attente de la conversation repartent un à un, dans l'ordre,
 * par l'envoi complet (7.5 étapes 1 à 8 : `messageId`, `sentAt` et sel neufs). Accusé, il quitte la file ; refusé, il
 * passe en échec, sans reprise ; une coupure le garde pour la reconnexion suivante. `ready` retient l'envoi tant que la
 * cible n'est pas lisible (journal du groupe en vérification).
 */
export function useQueueFlush(
  conversationId: string,
  ready: boolean,
  send: (body: string) => Promise<SendResult>,
): void {
  const { items, offline, epoch, settle, fail } = useOfflineQueue()
  const head = waitingIn(items, conversationId)[0]
  const busy = useRef(false)
  // L'époque où la reprise a buté sur une coupure : rien ne repart avant la reconnexion suivante.
  const stalled = useRef<number | null>(null)
  const [rounds, setRounds] = useState(0)
  useEffect(() => {
    if (offline || !ready || head === undefined || busy.current || stalled.current === epoch) {
      return
    }
    busy.current = true
    send(head.body)
      .then(
        (result) => {
          if (result.ok) {
            settle(head.localId)
          } else if (result.reason === 'network') {
            stalled.current = epoch
          } else {
            fail(head.localId, result)
          }
        },
        () => {
          // A10 : une erreur inattendue (stockage, accusé illisible) refuse l'envoi, comme au composeur.
          fail(head.localId, { ok: false, reason: 'refused', code: 'UNEXPECTED' })
        },
      )
      .finally(() => {
        busy.current = false
        setRounds((round) => round + 1)
      })
  }, [offline, ready, head, epoch, send, settle, fail, rounds])
}
