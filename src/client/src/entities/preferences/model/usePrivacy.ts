import { useQuery } from '@tanstack/react-query'
import { usePrivacyApi } from './privacyPort'

/** Clé de la confidentialité du compte (ACC-06). */
export const PRIVACY_QUERY_KEY = ['account', 'privacy'] as const

/** ACC-06 : confidentialité du compte, relue au retour du focus comme les préférences (ADR 0056). */
export function usePrivacy(enabled = true) {
  const api = usePrivacyApi()
  return useQuery({
    queryKey: PRIVACY_QUERY_KEY,
    queryFn: ({ signal }) => api.privacy(signal),
    enabled,
    refetchOnWindowFocus: 'always',
  })
}
