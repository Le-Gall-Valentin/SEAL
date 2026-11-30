import { useEffect, useState } from 'react'
import { useContactsVersion } from './contactsVersion'
import { useContactRegistry } from './useContactRegistry'

const NONE: ReadonlyMap<string, Uint8Array> = new Map()

function sameKeys(left: ReadonlyMap<string, Uint8Array>, right: ReadonlyMap<string, Uint8Array>) {
  return (
    left.size === right.size &&
    [...left].every(([userId, key]) => {
      const other = right.get(userId)
      return (
        other !== undefined && other.length === key.length && other.every((b, i) => b === key[i])
      )
    })
  )
}

/**
 * KEY-51, ADR 0048 décision 11 : parmi `userIds`, ceux dont une nouvelle clé attend l'acceptation dans le registre,
 * dans l'ordre donné, avec cette clé (l'IK en attente, la seule qu'« Accepter » peut adopter). Relu à chaque changement
 * du registre, sans requête.
 */
export function usePendingKeyChanges(
  ownerId: string,
  userIds: readonly string[],
): ReadonlyMap<string, Uint8Array> {
  const registry = useContactRegistry(ownerId)
  const version = useContactsVersion(ownerId)
  const [pending, setPending] = useState<ReadonlyMap<string, Uint8Array>>(NONE)
  const wanted = userIds.join(',')
  useEffect(() => {
    const run = { active: true }
    const ids = wanted === '' ? [] : wanted.split(',')
    void Promise.all(ids.map((userId) => registry.load(userId))).then(
      (entries) => {
        if (run.active) {
          const found = new Map(
            ids.flatMap((userId, index) => {
              const key = entries[index]?.pending?.ikPublic
              return key === undefined ? [] : [[userId, key] as const]
            }),
          )
          setPending((previous) => (sameKeys(previous, found) ? previous : found))
        }
      },
      () => undefined,
    )
    return () => {
      run.active = false
    }
  }, [registry, wanted, version])
  return pending
}
