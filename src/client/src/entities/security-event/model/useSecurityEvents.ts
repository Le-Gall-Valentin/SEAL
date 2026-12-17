import { useInfiniteQuery } from '@tanstack/react-query'
import { useSecurityEventsApi } from './securityEventsPort'

/** Clé du journal de sécurité du compte (ACC-08). */
export const SECURITY_EVENTS_QUERY_KEY = ['account', 'security-events'] as const

/** ACC-08 : le journal, page par page, du plus récent au plus ancien ; la suite se lit par le curseur `before`. */
export function useSecurityEvents() {
  const api = useSecurityEventsApi()
  return useInfiniteQuery({
    queryKey: SECURITY_EVENTS_QUERY_KEY,
    queryFn: ({ pageParam, signal }) => api.page(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  })
}
