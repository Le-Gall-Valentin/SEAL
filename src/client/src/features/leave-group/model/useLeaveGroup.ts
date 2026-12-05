import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useGroupOpSignerPort } from '@/entities/message'
import {
  type ConversationFailure,
  conversationFailureOf,
  invalidateConversations,
} from '@/entities/conversation'
import { failureOf, useSubmitGuard } from '@/shared/lib'
import { useLeaveGroupApi } from './leaveGroupPort'
import { GROUP_OP } from '@/shared/crypto'

/**
 * GRP-03 : tout membre part d'un groupe ; la liste est relue. Un groupe déjà quitté (404 NOT_FOUND, CNV-06) se traite
 * comme quitté : l'état voulu est atteint (ADR 0041, point 4).
 */
export function useLeaveGroup(me: string, onDone: () => void) {
  const client = useQueryClient()
  const api = useLeaveGroupApi()
  const signer = useGroupOpSignerPort()
  const guard = useSubmitGuard()
  const mutation = useMutation({
    mutationFn: async (conversationId: string) => {
      try {
        // GRP-10, GRP-11 : l'opération LEAVE signée, recalculée sur état périmé (ADR 0051).
        await signer.act(me, conversationId, GROUP_OP.LEAVE, [], '', (op) =>
          api.leave(conversationId, op),
        )
      } catch (error) {
        const failure = failureOf(error)
        if (!(failure.kind === 'refused' && failure.code === 'NOT_FOUND')) {
          throw error
        }
      }
    },
    onSuccess: async () => {
      // L'écran quitte d'abord le groupe (il en ignore le 404), puis la liste est relue.
      onDone()
      await invalidateConversations(client)
    },
  })
  const failure: ConversationFailure | null =
    mutation.error === null ? null : conversationFailureOf(mutation.error)
  return {
    pending: mutation.isPending,
    failure,
    leave: (conversationId: string) => {
      guard.run(() => mutation.mutateAsync(conversationId))
    },
    reset: () => {
      mutation.reset()
    },
  }
}
