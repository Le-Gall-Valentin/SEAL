import { useCallback } from 'react'
import { useContactRegistry } from '@/entities/contact'

/**
 * KEY-52, ADR 0054 (décision 9) : « Marquer comme vérifiée » la clé montrée d'un contact, après comparaison des
 * empreintes. La clé en attente montrée est adoptée, puis vérifiée ; une autre clé ne l'est pas (échec fermé). Le
 * changement de version du registre fait rejuger les messages et l'état affiché. Rend vrai si la clé est vérifiée.
 */
export function useVerifyKey(
  ownerId: string,
): (userId: string, shownIkPublic: Uint8Array) => Promise<boolean> {
  const registry = useContactRegistry(ownerId)
  return useCallback((userId, shown) => registry.markVerified(userId, shown), [registry])
}
