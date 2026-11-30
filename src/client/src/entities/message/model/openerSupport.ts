import type { QueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { type ActivityGate, createActivityGate, useClock } from '@/shared/lib'
import type { IMessagesApi, RecordedCertificate } from '../api/IMessagesApi'
import { certificateKey } from './messageCache'

/** AUTH-52 : un certificat inconnu attend une action de l'utilisateur ; le message reste `pending`. */
export class DeferredOpening extends Error {
  override readonly name = 'DeferredOpening'
}

/**
 * AUTH-52 : la garde d'activité d'un écran qui ouvre des messages. Afficher l'écran est une action de l'utilisateur :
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

/**
 * CDC 7.7 étape 6 : le certificat d'un numéro de série, gardé dans le cache de requêtes. Un certificat absent du cache
 * ne se lit qu'après une action récente (`recent`), sinon {@link DeferredOpening} (AUTH-52). TanStack refuse
 * `undefined` : un 404 se garde en `null`, puis redevient `undefined`.
 */
export async function readCertificate(
  client: QueryClient,
  api: IMessagesApi,
  serial: string,
  recent: boolean,
): Promise<RecordedCertificate | undefined> {
  const key = certificateKey(serial)
  const state = client.getQueryState(key)
  const cached = state?.data !== undefined && !state.isInvalidated
  if (!cached && !recent) {
    throw new DeferredOpening()
  }
  const recorded = await client.query({
    queryKey: key,
    queryFn: async ({ signal }) => (await api.certificate(serial, signal)) ?? null,
    staleTime: Number.POSITIVE_INFINITY,
  })
  return recorded ?? undefined
}
