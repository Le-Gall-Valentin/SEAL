import {
  type QueryClient,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'
import { type AuthorityCheck, checkAuthority, type KeyStore } from '@/shared/crypto'
import type { IAuthorityApi } from '../api/IAuthorityApi'
import { useAuthorityApi } from './authorityApiPort'
import { useKeyStore } from '@/entities/keyring/@x/authority'
import { AUTHORITY_QUERY_KEY, revocationListInvalid } from './authorityState'

/**
 * KEY-11 : clé servie comparée à celle de l'appareil, épinglée au premier usage ; un résultat « changed » ou
 * « invalid » bloque l'application (ADR 0027, point 5). Rien n'est gardé en cache après la sortie de la zone du
 * compte actif : chaque entrée attend un contrôle frais, qui seul décide de l'affichage (ADR 0027, point 7).
 */
export function useAuthorityCheck(): UseQueryResult<AuthorityCheck> {
  const api = useAuthorityApi()
  const store = useKeyStore()
  const client = useQueryClient()
  return useQuery({
    queryKey: AUTHORITY_QUERY_KEY,
    queryFn: ({ signal }) => checkAuthorityAndList(client, api, store, signal),
    gcTime: 0,
  })
}

/**
 * KEY-11, ADR 0049 (décision 8) : `invalid` dès qu'une liste de révocation mal signée a bloqué l'application (audit F3 :
 * le retour sur l'onglet relit l'Autorité, et ne doit pas lever le blocage) ; sinon le contrôle de la clé servie.
 */
export async function checkAuthorityAndList(
  client: QueryClient,
  api: IAuthorityApi,
  store: KeyStore,
  signal: AbortSignal,
): Promise<AuthorityCheck> {
  if (revocationListInvalid(client)) {
    return 'invalid'
  }
  return checkAuthority(store, await api.fetchAuthority(signal))
}
