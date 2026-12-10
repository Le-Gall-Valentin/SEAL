import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useKeyStore } from '@/entities/keyring'
import { useGroupOpSignerPort } from '@/entities/message'
import { type Account, endSession } from '@/entities/session'
import { eraseKeyStore, GROUP_OP } from '@/shared/crypto'
import { isFormFailure, useRetryAfterLock, useSubmitGuard } from '@/shared/lib'
import { activeGroupIds } from './activeGroups'
import { useDeleteAccountApi } from './deleteAccountApiPort'
import { deleteLeavingGroups, deletionFailureOf } from './deletion'

/**
 * ACC-07, ADR 0055 (décisions 7 et 10) : le mot de passe, s'il existe, ouvre le mode sudo ; DELETE /account, avec un
 * LEAVE signé par groupe sur 409 ; puis la base des clés de l'appareil est effacée et l'application revient à
 * /connexion. Un DELETE refusé garde les clés ; un compte sans mot de passe passe par la ré-authentification habituelle
 * au 403 REAUTH_REQUIRED.
 */
export function useDeleteAccount(account: Account, onReauthRequired: (retry: () => void) => void) {
  const api = useDeleteAccountApi()
  const signer = useGroupOpSignerPort()
  const store = useKeyStore()
  const client = useQueryClient()
  const guard = useSubmitGuard()
  const [blocked, setBlocked] = useState(false)
  const mutation = useMutation({
    mutationFn: async ({ username, password }: { username: string; password: string | null }) => {
      setBlocked(false)
      if (password !== null) {
        await api.reauthenticate(password)
      }
      await deleteLeavingGroups({
        deleteAccount: () => api.deleteAccount(username),
        activeGroups: async () => activeGroupIds(await api.conversations(), account.id),
        // GRP-10, GRP-11 : l'opération LEAVE signée, recalculée sur état périmé (ADR 0051).
        leave: (conversationId) =>
          signer.act(account.id, conversationId, GROUP_OP.LEAVE, [], '', (op) =>
            api.leave(conversationId, op),
          ),
      })
      // Le compte n'existe plus : un échec de l'effacement n'empêche pas le départ, et le rechargement efface les clés
      // gardées en mémoire (KEY-42).
      await eraseKeyStore(store, () => {
        setBlocked(true)
      }).catch(() => undefined)
    },
    onSuccess: () => {
      endSession(client)
      api.leaveApp()
    },
    onError: (error, variables) => {
      if (deletionFailureOf(error).kind === 'reauth-required') {
        onReauthRequired(() => {
          mutation.mutate({ ...variables, password: null })
        })
      }
    },
  })
  const locked = useRetryAfterLock(mutation.error, mutation.reset)
  const failure = mutation.error === null ? null : deletionFailureOf(mutation.error)
  return {
    pending: mutation.isPending,
    locked,
    /** Un autre onglet retient la base : « Fermez vos autres onglets SEAL pour terminer l’effacement. » */
    waiting: blocked && mutation.isPending,
    passwordRefused: failure?.kind === 'invalid-password',
    formFailure: failure !== null && isFormFailure(failure) ? failure : null,
    submit: (username: string, password: string | null) => {
      if (!mutation.isPending && !locked) {
        guard.run(() => mutation.mutateAsync({ username, password }))
      }
    },
    reset: () => {
      if (!locked) {
        mutation.reset()
      }
    },
  }
}
