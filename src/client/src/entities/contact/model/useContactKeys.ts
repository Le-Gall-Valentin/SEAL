import { useEffect, useState } from 'react'
import type { ContactEntry } from '@/shared/crypto'
import { useContactsVersion } from './contactsVersion'
import { useContactRegistry } from './useContactRegistry'

/**
 * KEY-52, ADR 0054 : verified, « Clé vérifiée » ; unverified, « Clé non vérifiée » ; changed, « Clé modifiée » (une
 * nouvelle clé attend l'acceptation, KEY-51).
 */
export interface ContactKey {
  readonly status: 'verified' | 'unverified' | 'changed'
  /** La clé à comparer : celle en attente quand elle existe, sinon la clé acceptée. */
  readonly ikPublic: Uint8Array
}

const NONE: ReadonlyMap<string, ContactKey> = new Map()

function keyOf(entry: ContactEntry): ContactKey {
  if (entry.pending !== null) {
    return { status: 'changed', ikPublic: entry.pending.ikPublic }
  }
  return {
    status: entry.verifiedAt === null ? 'unverified' : 'verified',
    ikPublic: entry.ikPublic,
  }
}

function sameKeys(left: ReadonlyMap<string, ContactKey>, right: ReadonlyMap<string, ContactKey>) {
  return (
    left.size === right.size &&
    [...left].every(([userId, key]) => {
      const other = right.get(userId)
      return (
        other !== undefined &&
        other.status === key.status &&
        other.ikPublic.length === key.ikPublic.length &&
        other.ikPublic.every((byte, i) => byte === key.ikPublic[i])
      )
    })
  )
}

/**
 * KEY-52, ADR 0054 (décisions 6 et 7) : l'état de la clé de chacun des `userIds` connus du registre, relu à chaque
 * changement du registre, sans requête. Un contact dont aucune clé n'a encore été vue est absent.
 */
export function useContactKeys(
  ownerId: string,
  userIds: readonly string[],
): ReadonlyMap<string, ContactKey> {
  const registry = useContactRegistry(ownerId)
  const version = useContactsVersion(ownerId)
  const [keys, setKeys] = useState<ReadonlyMap<string, ContactKey>>(NONE)
  const wanted = userIds.join(',')
  useEffect(() => {
    const run = { active: true }
    const ids = wanted === '' ? [] : wanted.split(',')
    void Promise.all(ids.map((userId) => registry.load(userId))).then(
      (entries) => {
        if (run.active) {
          const found = new Map(
            ids.flatMap((userId, index) => {
              const entry = entries[index]
              return entry === undefined ? [] : [[userId, keyOf(entry)] as const]
            }),
          )
          setKeys((previous) => (sameKeys(previous, found) ? previous : found))
        }
      },
      () => undefined,
    )
    return () => {
      run.active = false
    }
  }, [registry, wanted, version])
  return keys
}
