import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { ContactEntry } from '@/shared/crypto'
import { useContactsVersion } from './contactsVersion'
import { useContactRegistry } from './useContactRegistry'

const NONE: ReadonlyMap<string, ContactEntry> = new Map()

/**
 * KEY-51, KEY-52 : l'entrée du registre de chacun des `userIds` connus, dans l'ordre donné, relue à chaque changement
 * du registre (sa version), sans requête réseau. Un contact dont aucune clé n'a encore été vue est absent ; un registre
 * illisible ne montre rien.
 */
export function useContactEntries(
  ownerId: string,
  userIds: readonly string[],
): ReadonlyMap<string, ContactEntry> {
  const registry = useContactRegistry(ownerId)
  const version = useContactsVersion(ownerId)
  const query = useQuery({
    queryKey: ['contacts', ownerId, 'entries', userIds.join(','), version],
    queryFn: async () => {
      const entries = await Promise.all(userIds.map((userId) => registry.load(userId)))
      return new Map(
        userIds.flatMap((userId, index) => {
          const entry = entries[index]
          return entry === undefined ? [] : [[userId, entry] as const]
        }),
      )
    },
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  return query.data ?? NONE
}
