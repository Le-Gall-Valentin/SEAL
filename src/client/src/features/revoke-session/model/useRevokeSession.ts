import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ACCOUNT_SESSIONS_QUERY_KEY, useAccountSessionsApi } from '@/entities/account-session'
import { failureOf, useSubmitGuard } from '@/shared/lib'

/**
 * AUTH-54 : révoquer une autre session, ou toutes les autres. La liste est relue après chaque geste, réussi ou non :
 * une session déjà fermée (404) en disparaît aussi.
 */
export function useRevokeSession() {
  const api = useAccountSessionsApi()
  const client = useQueryClient()
  const guard = useSubmitGuard()
  const reread = () => client.invalidateQueries({ queryKey: ACCOUNT_SESSIONS_QUERY_KEY })
  const revoke = useMutation({ mutationFn: (id: string) => api.revoke(id), onSettled: reread })
  const revokeOthers = useMutation({ mutationFn: () => api.revokeOthers(), onSettled: reread })
  const error = revoke.error ?? revokeOthers.error
  const failure = error === null ? null : failureOf(error)
  return {
    pending: revoke.isPending || revokeOthers.isPending,
    // Une session déjà fermée n'est pas une erreur à montrer : elle quitte la liste.
    failure:
      failure === null || (failure.kind === 'refused' && failure.code === 'NOT_FOUND')
        ? null
        : failure,
    revoke: (id: string) => {
      revokeOthers.reset()
      guard.run(() => revoke.mutateAsync(id))
    },
    revokeOthers: () => {
      revoke.reset()
      guard.run(() => revokeOthers.mutateAsync())
    },
  }
}
