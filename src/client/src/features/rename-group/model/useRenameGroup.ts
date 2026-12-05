import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useGroupOpSignerPort } from '@/entities/message'
import {
  type ConversationFailure,
  conversationFailureOf,
  invalidateConversations,
  storeConversation,
} from '@/entities/conversation'
import { useSubmitGuard } from '@/shared/lib'
import { useRenameGroupApi } from './renameGroupPort'
import { GROUP_OP } from '@/shared/crypto'

interface Renaming {
  readonly conversationId: string
  readonly name: string
}

/**
 * GRP-03 : seul l'administrateur renomme ; la vue rendue remplace le détail. Un rôle périmé (FORBIDDEN) ou un groupe
 * disparu relit les conversations, pour que l'écran montre l'état réel.
 */
export function useRenameGroup(me: string, onDone: () => void) {
  const client = useQueryClient()
  const api = useRenameGroupApi()
  const signer = useGroupOpSignerPort()
  const guard = useSubmitGuard()
  const mutation = useMutation({
    // GRP-10, GRP-11 : l'opération RENAME signée, recalculée sur état périmé (ADR 0051).
    mutationFn: ({ conversationId, name }: Renaming) =>
      signer.act(me, conversationId, GROUP_OP.RENAME, [], name, (op) =>
        api.rename(conversationId, name, op),
      ),
    onSuccess: async (conversation) => {
      storeConversation(client, conversation)
      await invalidateConversations(client)
      onDone()
    },
    onError: async (error) => {
      const kind = conversationFailureOf(error).kind
      if (kind === 'forbidden' || kind === 'gone') {
        await invalidateConversations(client)
      }
    },
  })
  const failure: ConversationFailure | null =
    mutation.error === null ? null : conversationFailureOf(mutation.error)
  return {
    pending: mutation.isPending,
    failure,
    /** ADR 0024 (point 9) : le nom que le serveur a refusé, signalé tant que le champ le garde. */
    refusedName: failure?.kind === 'invalid-name' ? mutation.variables?.name : undefined,
    rename: (renaming: Renaming) => {
      guard.run(() => mutation.mutateAsync(renaming))
    },
    reset: () => {
      mutation.reset()
    },
  }
}
