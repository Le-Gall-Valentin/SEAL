import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query'
import { invalidateFriends } from '@/entities/friend'
import { failureOf, type FormFailure, isFormFailure, useSubmitGuard } from '@/shared/lib'
import { useBlocksApi } from './blocksPort'

/** Clé de la liste des comptes bloqués (FRD-12). */
export const BLOCKED_QUERY_KEY = ['account', 'blocks'] as const

/** FRD-12 : les comptes bloqués par le titulaire. */
export function useBlockedUsers() {
  const api = useBlocksApi()
  return useQuery({ queryKey: BLOCKED_QUERY_KEY, queryFn: ({ signal }) => api.blocked(signal) })
}

function formFailureOf(error: Error | null): FormFailure | null {
  if (error === null) {
    return null
  }
  const failure = failureOf(error)
  return isFormFailure(failure) ? failure : { kind: 'unexpected' }
}

/**
 * FRD-12, ADR 0056 (décision 6) : bloquer efface l'amitié et les invitations en attente entre les deux comptes ; les
 * listes d'amis et de blocages sont relues.
 */
export function useBlockUser(onDone: () => void) {
  const client = useQueryClient()
  const api = useBlocksApi()
  const guard = useSubmitGuard()
  const mutation = useMutation({
    mutationFn: (userId: string) => api.block(userId),
    onSuccess: async () => {
      await Promise.all([
        invalidateFriends(client),
        client.invalidateQueries({ queryKey: BLOCKED_QUERY_KEY }),
      ])
      onDone()
    },
  })
  return {
    pending: mutation.isPending,
    formFailure: formFailureOf(mutation.error),
    block: (userId: string) => {
      guard.run(() => mutation.mutateAsync(userId))
    },
    reset: () => {
      mutation.reset()
    },
  }
}

const UNBLOCK_KEY = ['account', 'blocks', 'unblock'] as const

/**
 * FRD-12 : débloquer retire la ligne ; rien d'autre ne revient (ni amitié, ni invitation). `onDone` suit la relecture
 * de la liste. Chaque déblocage en cours reste désactivé, même si un autre part entre-temps.
 */
export function useUnblockUser(onDone: () => void) {
  const client = useQueryClient()
  const api = useBlocksApi()
  const mutation = useMutation({
    mutationKey: UNBLOCK_KEY,
    mutationFn: (userId: string) => api.unblock(userId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: BLOCKED_QUERY_KEY })
      onDone()
    },
  })
  const pending = useMutationState({
    filters: { mutationKey: UNBLOCK_KEY, status: 'pending' },
    select: (pendingMutation) => pendingMutation.state.variables,
  })
  return {
    isPending: (userId: string) => pending.includes(userId),
    formFailure: formFailureOf(mutation.error),
    unblock: (userId: string) => {
      if (!pending.includes(userId)) {
        mutation.mutate(userId)
      }
    },
  }
}
