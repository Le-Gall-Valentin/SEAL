import { useEffect, useState } from 'react'
import { useContactsVersion } from './contactsVersion'
import { useContactRegistry } from './useContactRegistry'

const NONE: readonly string[] = []

/**
 * KEY-51, ADR 0048 décision 11 : parmi `userIds`, ceux dont une nouvelle clé attend l'acceptation dans le registre,
 * dans l'ordre donné. Relu à chaque changement du registre, sans requête.
 */
export function usePendingKeyChanges(
  ownerId: string,
  userIds: readonly string[],
): readonly string[] {
  const registry = useContactRegistry(ownerId)
  const version = useContactsVersion(ownerId)
  const [pending, setPending] = useState<readonly string[]>(NONE)
  const wanted = userIds.join(',')
  useEffect(() => {
    let current = true
    const ids = wanted === '' ? [] : wanted.split(',')
    void Promise.all(ids.map((userId) => registry.load(userId))).then(
      (entries) => {
        if (current) {
          const found = ids.filter((_, index) => (entries[index]?.pending ?? null) !== null)
          setPending((previous) => (previous.join(',') === found.join(',') ? previous : found))
        }
      },
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [registry, wanted, version])
  return pending
}
