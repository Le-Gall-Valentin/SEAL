import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { checkTransparency, type TransparencyCheck } from '@/shared/crypto'
import { useKeyStore } from '@/entities/keyring/@x/authority'
import { useAuthorityApi } from './authorityApiPort'
import { transparencySource } from './transparencySource'
import { isServerRefusal } from './transparencyRefusal'

/**
 * KEY-15, ADR 0059 (décisions 2 et 7) : le certificat de l'appareil est dans le journal de transparence, sous une tête
 * signée qui prolonge la dernière vérifiée. Relu à chaque entrée dans la zone du compte, donc après la publication du
 * certificat et à chaque ouverture de session. `unlogged` bloque SEAL et le reste pour la page, comme une liste de
 * révocation mal signée (KEY-11, audit F3) ; un refus du serveur vaut « unlogged » (décision 10) ; une panne laisse
 * la requête en erreur, sans verdict ni blocage (A10).
 */
export function useTransparencyCheck(ownerId: string): UseQueryResult<TransparencyCheck> {
  const api = useAuthorityApi()
  const store = useKeyStore()
  const client = useQueryClient()
  const queryKey = ['transparency', ownerId] as const
  return useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      client.getQueryData<TransparencyCheck>(queryKey) === 'unlogged'
        ? Promise.resolve<TransparencyCheck>('unlogged')
        : checkTransparency(store, ownerId, transparencySource(api, signal)).catch(
            (error: unknown) => {
              if (isServerRefusal(error)) {
                return 'unlogged' as const
              }
              throw error
            },
          ),
    gcTime: 0,
  })
}
