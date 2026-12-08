import { useMemo } from 'react'
import { useContactEntries } from './useContactEntries'

/**
 * KEY-51, ADR 0048 décision 11 : parmi `userIds`, ceux dont une nouvelle clé attend l'acceptation dans le registre,
 * dans l'ordre donné, avec cette clé (l'IK en attente, la seule qu'« Accepter » peut adopter). Relu à chaque changement
 * du registre, sans requête.
 */
export function usePendingKeyChanges(
  ownerId: string,
  userIds: readonly string[],
): ReadonlyMap<string, Uint8Array> {
  const entries = useContactEntries(ownerId, userIds)
  return useMemo(
    () =>
      new Map(
        [...entries].flatMap(([userId, entry]) =>
          entry.pending === null ? [] : [[userId, entry.pending.ikPublic] as const],
        ),
      ),
    [entries],
  )
}
