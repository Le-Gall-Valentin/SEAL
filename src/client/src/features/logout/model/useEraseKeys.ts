import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useKeyStore } from '@/entities/keyring'
import { endSession } from '@/entities/session'
import { eraseKeyStore } from '@/shared/crypto'
import { failureOf, useSubmitGuard } from '@/shared/lib'
import { useLogoutApi } from './logoutApiPort'

/** KEY-42 : la base des clés de l'appareil n'a pas pu être supprimée ; la session n'a pas été fermée. */
class EraseFailedError extends Error {
  override readonly name = 'EraseFailedError'
}

/** erase : « Les clés n’ont pas pu être effacées. Réessayez. » ; network et unexpected : la déconnexion a échoué. */
export type EraseFailure = { readonly kind: 'erase' | 'network' | 'unexpected' }

function reloadPage(): void {
  window.location.reload()
}

/**
 * KEY-42, ADR 0054 (décision 1) : supprime toute la base IndexedDB de l'appareil, puis ferme la session. Les clés sont
 * effacées d'abord : si la suppression échoue, la session reste ouverte et l'échec s'affiche, au lieu d'une session
 * fermée sur des clés restées sur l'appareil. Le trousseau, ouvert une fois au démarrage, est fermé par la
 * suppression : la page se recharge, ce qui efface aussi les clés gardées en mémoire. Rejouer est sans effet sur une
 * base déjà supprimée.
 *
 * ADR 0054 (décision 19) : une base retenue par un autre onglet fait attendre (waiting) jusqu'à sa fermeture. Une fois
 * la base supprimée, la page se recharge même si la déconnexion échoue : fermer le dialogue recharge.
 */
export function useEraseKeys(reload: () => void = reloadPage) {
  const api = useLogoutApi()
  const store = useKeyStore()
  const client = useQueryClient()
  const guard = useSubmitGuard()
  const [blocked, setBlocked] = useState(false)
  const mutation = useMutation({
    mutationFn: async () => {
      setBlocked(false)
      try {
        await eraseKeyStore(store, () => {
          setBlocked(true)
        })
      } catch (error) {
        throw new EraseFailedError('KEY-42 : clés non effacées', { cause: error })
      }
      await api.logout()
    },
    onSuccess: () => {
      endSession(client)
      reload()
    },
  })
  const failure = failureFrom(mutation.error)
  return {
    pending: mutation.isPending,
    /** Un autre onglet retient la base : « Fermez vos autres onglets SEAL pour terminer l’effacement. » */
    waiting: blocked && mutation.isPending,
    failure,
    erase: () => {
      guard.run(() => mutation.mutateAsync())
    },
    /**
     * « Annuler » : l'échec d'une tentative ne reparaît pas à la prochaine ouverture. Seul l'échec `erase` laisse la base
     * en place ; après tout autre échec, les clés sont effacées et la page se recharge.
     */
    reset: () => {
      if (failure !== null && failure.kind !== 'erase') {
        reload()
        return
      }
      mutation.reset()
    },
  }
}

function failureFrom(error: Error | null): EraseFailure | null {
  if (error === null) {
    return null
  }
  if (error instanceof EraseFailedError) {
    return { kind: 'erase' }
  }
  return { kind: failureOf(error).kind === 'network' ? 'network' : 'unexpected' }
}
