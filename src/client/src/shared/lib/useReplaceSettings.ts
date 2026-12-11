import { useMutation, useQueryClient } from '@tanstack/react-query'
import { failureOf } from './failure'
import { announceSettingsSaved } from './settingsSync'

/** Échec d'un enregistrement : serveur injoignable, ou toute autre erreur (réponse refusée par Zod comprise). */
export type SettingsFailure = { readonly kind: 'network' } | { readonly kind: 'unexpected' }

/**
 * ACC-05, ACC-06, ADR 0056 (décision 3) : réglages remplacés en entier. Le choix s'affiche aussitôt dans le cache de
 * `queryKey` ; les enregistrements partent un par un, dans l'ordre (portée commune), chacun portant les choix
 * précédents ; seul le dernier remet la valeur du serveur. Un échec relit la valeur du serveur. Tant que `current` n'est
 * pas lu (`undefined`), un choix n'enregistre rien : des défauts ne remplacent jamais les réglages du compte.
 */
export function useReplaceSettings<Settings extends object>(
  queryKey: readonly string[],
  current: Settings | undefined,
  save: (next: Settings) => Promise<Settings>,
) {
  const client = useQueryClient()
  const saveKey = [...queryKey, 'save']
  const mutation = useMutation({
    mutationKey: saveKey,
    scope: { id: saveKey.join(':') },
    mutationFn: save,
    onSuccess: (saved) => {
      // ADR 0056 (décision 20) : les autres onglets relisent ; leur prochain choix part de cette valeur.
      announceSettingsSaved(queryKey)
      // Un enregistrement plus récent attend encore : sa valeur affichée reste.
      if (client.isMutating({ mutationKey: saveKey }) <= 1) {
        client.setQueryData(queryKey, saved)
      }
    },
    onError: () => client.invalidateQueries({ queryKey }),
  })

  const change = (patch: Partial<Settings>) => {
    if (current === undefined) {
      return
    }
    const next: Settings = { ...current, ...patch }
    void client.cancelQueries({ queryKey })
    client.setQueryData(queryKey, next)
    mutation.mutate(next)
  }

  const failure: SettingsFailure | null =
    mutation.error === null
      ? null
      : failureOf(mutation.error).kind === 'network'
        ? { kind: 'network' }
        : { kind: 'unexpected' }

  return { change, failure }
}
