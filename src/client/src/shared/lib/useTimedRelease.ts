import { useEffect, useEffectEvent } from 'react'

/** Plus long délai de setTimeout (32 bits signés) : au-delà, le minuteur partirait aussitôt. */
const MAX_TIMER_DELAY_MS = 2_147_483_647

/**
 * SEC-10 : appelle `release` quand `seconds` sont écoulées (Retry-After), délai borné. Le minuteur ne dépend que de la
 * durée : un nouveau rendu, ou une nouvelle fonction `release`, ne le relance pas. `null` : rien à attendre.
 */
export function useTimedRelease(seconds: number | null, release: () => void): void {
  const onRelease = useEffectEvent(release)
  useEffect(() => {
    if (seconds === null) {
      return undefined
    }
    const timer = setTimeout(
      () => {
        onRelease()
      },
      Math.min(seconds * 1000, MAX_TIMER_DELAY_MS),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [seconds])
}
