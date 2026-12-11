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

/** ADR 0056 (décision 25) : 5 secondes après un échec réseau ; les secondes de `retryAfterSeconds`. */
export const FLUSH_DELAYS: FlushDelays = { networkRetryMs: 5_000, secondMs: 1_000 }

/**
 * MSG-10, ADR 0056 (décisions 8 et 25) : en ligne, les messages en attente de la conversation repartent un à un, dans
 * l'ordre, par l'envoi complet (7.5 étapes 1 à 8 : `messageId`, `sentAt` et sel neufs). Accusé, il quitte la file ;
 * refusé, il passe en échec, sans reprise. Un échec réseau relance la reprise 5 secondes plus tard, ou dès la
 * reconnexion ; une limite de débit la suspend jusqu'à l'échéance, même à travers une reconnexion, le message restant
 * en attente. `ready` retient l'envoi tant que la cible n'est pas lisible (journal du groupe en vérification). Un
 * message n'a qu'un envoi en cours, même si la reprise est démontée puis remontée (`claim`).
 */
export function useQueueFlush(
  conversationId: string,
  ready: boolean,
  send: (body: string) => Promise<SendResult>,
  delays: FlushDelays = FLUSH_DELAYS,
): void {
  const { items, offline, epoch, settle, fail, claim, release } = useOfflineQueue()
  const head = waitingIn(items, conversationId)[0]
  // Échec réseau : l'époque où la reprise s'est suspendue ; une reconnexion (époque suivante) ou le délai la relance.
  const pausedEpoch = useRef<number | null>(null)
  // Limite de débit : une échéance absolue, qu'une reconnexion ne lève pas (SEC-10, TRN-13).
  const resumeAt = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mounted = useRef(false)
  const [rounds, setRounds] = useState(0)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    if (
      offline ||
      !ready ||
      head === undefined ||
      pausedEpoch.current === epoch ||
      Date.now() < resumeAt.current
    ) {
      return
    }
    if (!claim(head.localId)) {
      return
    }
    pausedEpoch.current = null
    // Un envoi achevé après le démontage ne laisse aucun minuteur derrière lui.
    const wake = (ms: number, then: () => void) => {
      if (!mounted.current) {
        return
      }
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        then()
        setRounds((round) => round + 1)
      }, ms)
    }
    send(head.body)
      .then(
        (result) => {
          if (result.ok) {
            settle(head.localId)
          } else if (result.reason === 'network') {
            pausedEpoch.current = epoch
            wake(delays.networkRetryMs, () => {
              pausedEpoch.current = null
            })
          } else if (result.reason === 'rate_limited') {
            // A06 : une échéance nulle (serveur fautif) ne fait pas boucler la reprise ; une seconde au moins.
            const ms =
              Math.max(1, result.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS) * delays.secondMs
            resumeAt.current = Date.now() + ms
            wake(ms, () => undefined)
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
