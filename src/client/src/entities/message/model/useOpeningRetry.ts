import { useCallback, useEffect, useMemo, useRef } from 'react'
import { StaleRevocationListError } from '@/entities/authority/@x/message'
import type { ActivityGate } from '@/shared/lib'
import { DeferredOpening } from './openerSupport'

const FIRST_DELAY_MS = 2_000
const MAX_DELAY_MS = 60_000

/** Ce que le fil et les aperçus font d'une ouverture refusée ou réussie. */
export interface OpeningRetry {
  /** L'ouverture a échoué : un report (AUTH-52) attend la prochaine action, une panne un délai croissant. */
  readonly failed: (error: unknown) => void
  /** Une ouverture a réussi : le prochain délai repart du plus court. */
  readonly succeeded: () => void
}

/**
 * A10, ADR 0061 (décision 1) : relance des ouvertures en échec. Un report (certificat ou liste de révocation à relire
 * après une action, AUTH-52) passe par la garde d'activité ; une panne se retente après un délai qui double, de 2 s à
 * 1 min, pour ne jamais redemander une ressource en rafale. `retry` vide la liste des échecs et relance l'ouverture.
 */
export function useOpeningRetry(
  gate: Pick<ActivityGate, 'run'>,
  key: string,
  retry: () => void,
): OpeningRetry {
  const delay = useRef(FIRST_DELAY_MS)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Démonté, une ouverture encore en cours ne programme plus rien ; remis à zéro à chaque montage (StrictMode).
  const disposed = useRef(false)
  useEffect(() => {
    disposed.current = false
    return () => {
      disposed.current = true
      if (timer.current !== null) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [])
  const failed = useCallback(
    (error: unknown) => {
      if (disposed.current) {
        return
      }
      if (error instanceof DeferredOpening || error instanceof StaleRevocationListError) {
        gate.run(key, retry)
        return
      }
      if (timer.current !== null) {
        return
      }
      const wait = delay.current
      delay.current = Math.min(wait * 2, MAX_DELAY_MS)
      timer.current = setTimeout(() => {
        timer.current = null
        gate.run(key, retry)
      }, wait)
    },
    [gate, key, retry],
  )
  const succeeded = useCallback(() => {
    delay.current = FIRST_DELAY_MS
  }, [])
  return useMemo(() => ({ failed, succeeded }), [failed, succeeded])
}
