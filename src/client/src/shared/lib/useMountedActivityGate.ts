import { useEffect, useMemo, useRef } from 'react'
import { type ActivityGate, createActivityGate } from './activityGate'
import { useClock } from './clock'

/**
 * AUTH-52 : la garde d'activité d'un écran ouvert par l'utilisateur. L'afficher est une action de l'utilisateur :
 * la garde la compte dès le montage.
 */
export function useMountedActivityGate(): Pick<ActivityGate, 'run' | 'recent'> {
  const clock = useClock()
  const gate = useRef<ActivityGate | null>(null)
  useEffect(() => {
    const created = createActivityGate({ now: () => clock.now(), actedAt: clock.now() })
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
