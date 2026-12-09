import { useQuery } from '@tanstack/react-query'
import { useAccountSessionsApi } from './accountSessionsPort'

/** Clé des sessions du compte (AUTH-54). */
export const ACCOUNT_SESSIONS_QUERY_KEY = ['account', 'sessions'] as const

export function useAccountSessions() {
  const api = useAccountSessionsApi()
  return useQuery({
    queryKey: ACCOUNT_SESSIONS_QUERY_KEY,
    queryFn: ({ signal }) => api.sessions(signal),
  })
}
