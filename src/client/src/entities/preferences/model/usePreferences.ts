import { useQuery } from '@tanstack/react-query'
import { usePreferencesApi } from './preferencesPort'

/** Clé des préférences du compte (ACC-05). */
export const PREFERENCES_QUERY_KEY = ['account', 'preferences'] as const

/**
 * ACC-05 : préférences du compte, relues au retour du focus et après un enregistrement dans un autre onglet
 * (`useSettingsSync`) : un onglet ne réécrit jamais une copie que l'autre a déjà remplacée (plan de la PR 5, Review
 * Focus 1).
 */
export function usePreferences(enabled = true) {
  const api = usePreferencesApi()
  return useQuery({
    queryKey: PREFERENCES_QUERY_KEY,
    queryFn: ({ signal }) => api.preferences(signal),
    enabled,
    refetchOnWindowFocus: 'always',
  })
}
