import { useMemo } from 'react'
import type { ContactEntry } from '@/shared/crypto'
import { useContactEntries } from './useContactEntries'

/**
 * KEY-52, ADR 0054 : verified, « Clé vérifiée » ; unverified, « Clé non vérifiée » ; changed, « Clé modifiée » (une
 * nouvelle clé attend l'acceptation, KEY-51).
 */
export interface ContactKey {
  readonly status: 'verified' | 'unverified' | 'changed'
  /** La clé à comparer : celle en attente quand elle existe, sinon la clé acceptée. */
  readonly ikPublic: Uint8Array
}

function keyOf(entry: ContactEntry): ContactKey {
  if (entry.pending !== null) {
    return { status: 'changed', ikPublic: entry.pending.ikPublic }
  }
  return {
    status: entry.verifiedAt === null ? 'unverified' : 'verified',
    ikPublic: entry.ikPublic,
  }
}

/**
 * KEY-52, ADR 0054 (décisions 6 et 7) : l'état de la clé de chacun des `userIds` connus du registre, relu à chaque
 * changement du registre, sans requête. Un contact dont aucune clé n'a encore été vue est absent.
 */
export function useContactKeys(
  ownerId: string,
  userIds: readonly string[],
): ReadonlyMap<string, ContactKey> {
  const entries = useContactEntries(ownerId, userIds)
  return useMemo(
    () => new Map([...entries].map(([userId, entry]) => [userId, keyOf(entry)] as const)),
    [entries],
  )
}
