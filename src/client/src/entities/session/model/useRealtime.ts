import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useState } from 'react'
import type { RealtimeEvent } from '../api/IRealtimeApi'
import { useRealtimeApi } from './realtimePort'
import { useSessionApi } from './sessionApiPort'
import { endSession, SESSION_QUERY_KEY } from './useCurrentAccount'

interface RealtimeHandlers {
  readonly onEvent: (event: RealtimeEvent) => void
  readonly onOpen: () => void
  /**
   * ADR 0044 (décision 2) : quand rouvrir une connexion tombée ; obligatoire, car une poignée de main prolonge la
   * session (AUTH-52).
   */
  readonly beforeReconnect: (resume: () => void) => void
}

/** ADR 0044 (décision 6) : `restored` s'efface seul après ce délai (maquette Etats, « rétablie » s'efface seul). */
export const RESTORED_SHOWN_MS = 3_000

/** ADR 0044 (décision 6), maquette Etats : état du temps réel montré par le bandeau « Connexion temps réel ». */
export type RealtimeStatus = 'live' | 'cut' | 'restored'

/**
 * TRN-10, TRN-12 : une connexion temps réel tant que le composant est monté, sous la session complète d'un compte
 * actif. Sa fin côté serveur (AUTH-53) termine la session du client ; des refus (4429) la laissent, sans temps réel ;
 * une connexion injoignable fait relire /me (ADR 0044).
 */
export function useRealtime(handlers: RealtimeHandlers): RealtimeStatus {
  const api = useRealtimeApi()
  const client = useQueryClient()
  const onEvent = useEffectEvent(handlers.onEvent)
  const onOpen = useEffectEvent(handlers.onOpen)
  const beforeReconnect = useEffectEvent(handlers.beforeReconnect)
  const sessionApi = useSessionApi()
  const [status, setStatus] = useState<RealtimeStatus>('live')
  // ADR 0044 (décision 2), AUTH-53 : /me relu ; une session finie pendant la coupure (null) est terminée, et les
  // données lues sous le compte oubliées. Une erreur réseau laisse la session : la reconnexion continue.
  const unreachable = useEffectEvent(() => {
    client
      .query({
        queryKey: SESSION_QUERY_KEY,
        queryFn: ({ signal }) => sessionApi.me(signal),
        staleTime: 0,
      })
      .then(
        (account) => {
          if (account === null) {
            endSession(client)
          }
        },
        () => undefined,
      )
  })
  useEffect(
    () =>
      api.connect({
        onEvent: (event) => {
          onEvent(event)
        },
        onOpen: () => {
          onOpen()
        },
        onEnd: (reason) => {
          if (reason === 'session') {
            endSession(client)
          } else {
            // ADR 0048 décision 13 : refusée trois fois, la connexion ne se rouvrira pas ; « Reconnexion… » s'efface.
            setStatus('live')
          }
        },
        beforeReconnect: (resume) => {
          beforeReconnect(resume)
        },
        onUnreachable: () => {
          unreachable()
        },
        onStatus: setStatus,
      }),
    [api, client],
  )
  // Rien n'est lu ni envoyé : le bandeau ne fait qu'afficher (AUTH-52).
  useEffect(() => {
    if (status !== 'restored') {
      return
    }
    const timer = setTimeout(() => {
      setStatus((current) => (current === 'restored' ? 'live' : current))
    }, RESTORED_SHOWN_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [status])
  return status
}
