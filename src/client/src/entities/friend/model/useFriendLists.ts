import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { allPages } from '@/shared/lib'
import { newestFirst, sortFriends } from './friends'
import type { IFriendsApi } from '../api/IFriendsApi'
import { useFriendsApi } from './friendsPort'

/** Racine des clés des amis : une action la relit toute (ADR 0037, point 2). */
export const FRIENDS_ROOT_KEY = ['friends'] as const
export const FRIENDS_KEY = ['friends', 'list'] as const
export const RECEIVED_REQUESTS_KEY = ['friends', 'received'] as const
export const SENT_REQUESTS_KEY = ['friends', 'sent'] as const

/**
 * FRD-10 : tous les amis encore actifs, triés par nom affiché (ADR 0038, point 6). `enabled` faux : rien n'est lu, la
 * liste déjà gardée reste servie (un dialogue fermé).
 */
export function useFriends({ enabled = true }: { readonly enabled?: boolean } = {}) {
  return useQuery({ ...friendsQuery(useFriendsApi()), enabled })
}

/** FRD-10 : une seule requête des amis, sous une seule clé, pour la liste et pour l'amitié (ADR 0061, décision 4). */
function friendsQuery(api: IFriendsApi) {
  return {
    queryKey: FRIENDS_KEY,
    queryFn: async ({ signal }: { readonly signal: AbortSignal }) =>
      sortFriends(await allPages((after) => api.friends(after, signal))),
  }
}

/**
 * CNV-02, ADR 0061 (décision 4) : l'amitié avec `userId`, relue du serveur, pour dire pourquoi une directe refuse
 * l'envoi.
 */
export function useIsFriend(): (userId: string) => Promise<boolean> {
  const api = useFriendsApi()
  const client = useQueryClient()
  return useCallback(
    async (userId) => {
      const friends = await client.query({ ...friendsQuery(api), staleTime: 0 })
      const wanted = userId.toLowerCase()
      return friends.some((friend) => friend.userId.toLowerCase() === wanted)
    },
    [api, client],
  )
}

/**
 * FRD-04 : invitations reçues en attente, la plus récente d'abord, relues au retour du focus (ADR 0037, point 2) et
 * sur les trames friend.* (ADR 0043).
 */
export function useReceivedRequests() {
  const api = useFriendsApi()
  return useQuery({
    queryKey: RECEIVED_REQUESTS_KEY,
    queryFn: async ({ signal }) =>
      newestFirst(await allPages((after) => api.receivedRequests(after, signal))),
    refetchOnWindowFocus: true,
  })
}

/** Invitations envoyées en attente, la plus récente d'abord. */
export function useSentRequests() {
  const api = useFriendsApi()
  return useQuery({
    queryKey: SENT_REQUESTS_KEY,
    queryFn: async ({ signal }) =>
      newestFirst(await allPages((after) => api.sentRequests(after, signal))),
  })
}

/** ADR 0037 (point 2) : après chaque action, les trois listes et le compteur sont relus. */
export function invalidateFriends(client: QueryClient): Promise<void> {
  return client.invalidateQueries({ queryKey: FRIENDS_ROOT_KEY })
}

/**
 * ADR 0043, ADR 0044 (décision 1) : une trame ou une reconnexion rend les trois listes et le compteur périmés, sans requête ; ils sont
 * relus au prochain affichage, au retour du focus ou par {@link refetchFriends}.
 */
export function markFriendsStale(client: QueryClient): Promise<void> {
  return client.invalidateQueries({ queryKey: FRIENDS_ROOT_KEY, refetchType: 'none' })
}

/**
 * ADR 0044 (décision 1) : relit ceux qui sont affichés et périmés. Une lecture déjà en cours, partie avant la trame,
 * est relancée : son résultat serait antérieur au changement annoncé. La garde d'activité regroupe les rafales.
 */
export function refetchFriends(client: QueryClient): Promise<void> {
  return client.refetchQueries({ queryKey: FRIENDS_ROOT_KEY, type: 'active', stale: true })
}
