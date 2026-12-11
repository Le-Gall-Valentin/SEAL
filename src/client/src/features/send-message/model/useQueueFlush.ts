import { useEffect, useRef, useState } from 'react'
import { waitingIn } from './offlineQueue'
import { useOfflineQueue } from './offlineQueueStore'
import { DEFAULT_RETRY_SECONDS, type SendResult } from './sendMessage'

/** ADR 0056 (décision 25) : les attentes de la reprise, injectées pour les tests. */
export interface FlushDelays {
  /** Après un échec réseau sans coupure (accusé hors délai, requête échouée). */
  readonly networkRetryMs: number
  /** La durée d'une seconde de `retryAfterSeconds` (SEC-10, TRN-13). */
  readonly secondMs: number
}

const DELAYS: FlushDelays = { networkRetryMs: 5_000, secondMs: 1_000 }

/**
 * MSG-10, ADR 0056 (décisions 8 et 25) : en ligne, les messages en attente de la conversation repartent un à un, dans
 * l'ordre, par l'envoi complet (7.5 étapes 1 à 8 : `messageId`, `sentAt` et sel neufs). Accusé, il quitte la file ;
 * refusé, il passe en échec, sans reprise. Un échec réseau relance la reprise 5 secondes plus tard, ou dès la
 * reconnexion ; une limite de débit la suspend jusqu'à l'échéance, le message restant en attente. `ready` retient
 * l'envoi tant que la cible n'est pas lisible (journal du groupe en vérification). Un message n'a qu'un envoi en cours,
 * même si la reprise est démontée puis remontée (`claim`).
 */
export function useQueueFlush(
  conversationId: string,
  ready: boolean,
  send: (body: string) => Promise<SendResult>,
  delays: FlushDelays = DELAYS,
): void {
  const { items, offline, epoch, settle, fail, claim, release } = useOfflineQueue()
  const head = waitingIn(items, conversationId)[0]
  // L'époque où la reprise s'est suspendue ; une reconnexion (époque suivante) ou l'échéance la relance.
  const paused = useRef<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [rounds, setRounds] = useState(0)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )
  useEffect(() => {
    if (offline || !ready || head === undefined || paused.current === epoch) {
      return
    }
    if (!claim(head.localId)) {
      return
    }
    paused.current = null
    const pause = (ms: number) => {
      paused.current = epoch
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        paused.current = null
        setRounds((round) => round + 1)
      }, ms)
    }
    send(head.body)
      .then(
        (result) => {
          if (result.ok) {
            settle(head.localId)
          } else if (result.reason === 'network') {
            pause(delays.networkRetryMs)
          } else if (result.reason === 'rate_limited') {
            pause((result.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS) * delays.secondMs)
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
        release(head.localId)
        setRounds((round) => round + 1)
      })
  }, [offline, ready, head, epoch, send, settle, fail, claim, release, delays, rounds])
}
