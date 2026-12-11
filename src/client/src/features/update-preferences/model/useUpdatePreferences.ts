import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_QUERY_KEY,
  type Preferences,
  usePreferences,
  usePreferencesApi,
} from '@/entities/preferences'
import { failureOf } from '@/shared/lib'

const SAVE_KEY = [...PREFERENCES_QUERY_KEY, 'save'] as const

/** Échec d'un enregistrement : serveur injoignable, ou toute autre erreur (réponse refusée par Zod comprise). */
export type PreferencesFailure = { readonly kind: 'network' } | { readonly kind: 'unexpected' }

/**
 * ACC-05, ADR 0056 (décision 3) : chaque choix remplace l'objet entier. Le choix s'affiche aussitôt ; les
 * enregistrements partent un par un, dans l'ordre (portée commune), chacun portant les choix précédents. Un échec
 * relit la valeur du serveur.
 */
export function useUpdatePreferences() {
  const api = usePreferencesApi()
  const client = useQueryClient()
  const current = usePreferences().data ?? DEFAULT_PREFERENCES
  const mutation = useMutation({
    mutationKey: SAVE_KEY,
    scope: { id: SAVE_KEY.join(':') },
    mutationFn: (next: Preferences) => api.save(next),
    onSuccess: (saved) => {
      // Un enregistrement plus récent attend encore : sa valeur affichée reste.
      if (client.isMutating({ mutationKey: SAVE_KEY }) <= 1) {
        client.setQueryData(PREFERENCES_QUERY_KEY, saved)
      }
    },
    onError: () => client.invalidateQueries({ queryKey: PREFERENCES_QUERY_KEY }),
  })

  const change = (patch: Partial<Preferences>) => {
    const next: Preferences = { ...current, ...patch }
    void client.cancelQueries({ queryKey: PREFERENCES_QUERY_KEY })
    client.setQueryData(PREFERENCES_QUERY_KEY, next)
    mutation.mutate(next)
  }

  const failure: PreferencesFailure | null =
    mutation.error === null
      ? null
      : failureOf(mutation.error).kind === 'network'
        ? { kind: 'network' }
        : { kind: 'unexpected' }

  return { preferences: current, change, failure }
}
