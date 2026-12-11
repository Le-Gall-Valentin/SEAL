import { PRIVACY_QUERY_KEY, usePrivacy, usePrivacyApi } from '@/entities/preferences'
import { useReplaceSettings } from '@/shared/lib'

/**
 * ACC-06, ADR 0056 (décision 3) : chaque choix remplace l'objet entier de la confidentialité. `privacy` reste
 * `undefined` tant que la valeur du serveur n'est pas lue, et `loadFailed` dit si sa lecture a échoué : l'écran
 * n'affiche jamais des défauts comme réglages du compte.
 */
export function useUpdatePrivacy() {
  const api = usePrivacyApi()
  const query = usePrivacy()
  const { change, failure } = useReplaceSettings(PRIVACY_QUERY_KEY, query.data, (next) =>
    api.save(next),
  )
  return {
    privacy: query.data,
    loadFailed: query.isError,
    retry: () => {
      void query.refetch()
    },
    change,
    failure,
  }
}
