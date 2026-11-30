import { useEffect, useMemo, useRef } from 'react'
import { type ActivityGate, createActivityGate } from './activityGate'
import { useClock } from './clock'
import { sinceLastGesture, trackGestures } from './gestureTracker'

trackGestures()

/**
 * AUTH-52 : la garde d'activité d'un écran ouvert par l'utilisateur. Elle part du dernier geste sur la page : un écran
 * ouvert d'un clic compte comme une action, un écran remonté par une réponse du serveur longtemps après, non. Avant tout
 * geste (chargement de la page), le montage compte.
 */
export function useMountedActivityGate(): Pick<ActivityGate, 'run' | 'recent'> {
  const clock = useClock()
  const gate = useRef<ActivityGate | null>(null)
  useEffect(() => {
    const elapsed = sinceLastGesture()
    const created = createActivityGate({
      now: () => clock.now(),
      actedAt: clock.now() - (elapsed ?? 0),
    })
    gate.current = created
    return () => {
      created.dispose()
      gate.current = null
    }
  }, [clock])
  // Un objet stable, qui délègue à la garde du moment : les rappels mémorisés n'en dépendent qu'une fois.
  return useMemo(
    () => ({
      run: (key: string, task: () => void) => {
        gate.current?.run(key, task)
      },
      recent: () => gate.current?.recent() === true,
    }),
    [],
  )
}
