import { PREFERENCES_QUERY_KEY, usePreferences, usePreferencesApi } from '@/entities/preferences'
import { useReplaceSettings } from '@/shared/lib'

/**
 * ACC-05, ADR 0056 (décision 3) : chaque choix remplace l'objet entier des préférences. `preferences` reste
 * `undefined` tant que la valeur du serveur n'est pas lue, et `loadFailed` dit si sa lecture a échoué : l'écran
 * n'affiche jamais des défauts comme réglages du compte.
 */
export function useUpdatePreferences() {
  const api = usePreferencesApi()
  const query = usePreferences()
  const { change, failure } = useReplaceSettings(PREFERENCES_QUERY_KEY, query.data, (next) =>
    api.save(next),
  )
  return {
    preferences: query.data,
    loadFailed: query.isError,
    retry: () => {
      void query.refetch()
    },
    change,
    failure,
  }
}
