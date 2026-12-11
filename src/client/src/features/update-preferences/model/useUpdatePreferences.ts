import {
  DEFAULT_PREFERENCES,
  PREFERENCES_QUERY_KEY,
  usePreferences,
  usePreferencesApi,
} from '@/entities/preferences'
import { useReplaceSettings } from '@/shared/lib'

/** ACC-05, ADR 0056 (décision 3) : chaque choix remplace l'objet entier des préférences. */
export function useUpdatePreferences() {
  const api = usePreferencesApi()
  const preferences = usePreferences().data ?? DEFAULT_PREFERENCES
  const { change, failure } = useReplaceSettings(PREFERENCES_QUERY_KEY, preferences, (next) =>
    api.save(next),
  )
  return { preferences, change, failure }
}
