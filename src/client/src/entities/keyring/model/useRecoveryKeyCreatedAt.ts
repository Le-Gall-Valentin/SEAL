import { useQuery } from '@tanstack/react-query'
import { useKeysApi } from './keysApiPort'

/**
 * KEY-35, ADR 0054 (décisions 3 et 5) : la date de la clé de récupération du compte, lue au coffre servi (« Clé de
 * récupération · créée le … ») ; `createdAt` est absent tant qu'elle est lue, sans coffre, ou en échec de lecture.
 * `refresh` la relit, après une régénération.
 */
export function useRecoveryKeyCreatedAt(userId: string): {
  readonly createdAt: number | undefined
  readonly refresh: () => void
} {
  const api = useKeysApi()
  const query = useQuery({
    queryKey: ['recovery-key-created-at', userId],
    queryFn: async () => (await api.readVault())?.recoveryKeyCreatedAt ?? null,
    retry: false,
  })
  return {
    createdAt: query.data ?? undefined,
    refresh: () => {
      void query.refetch()
    },
  }
}
