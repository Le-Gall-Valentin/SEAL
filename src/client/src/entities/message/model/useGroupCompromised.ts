import { useQuery } from '@tanstack/react-query'
import { type GroupStanding, groupVerdictKey } from './groupOpsCache'

/**
 * GRP-13, ADR 0052 (décision 5) : ce que l'ouverture de ce groupe a établi de son journal pendant la session, ou
 * `undefined` ; rien n'est lu pour cela (AUTH-52). `null` pour une directe.
 */
export function useGroupStanding(conversationId: string | null): GroupStanding | undefined {
  return useQuery<GroupStanding>({
    queryKey: groupVerdictKey(conversationId ?? ''),
    queryFn: () => Promise.reject(new Error('verdict calculé à l’ouverture du groupe')),
    enabled: false,
    staleTime: Number.POSITIVE_INFINITY,
  }).data
}

/**
 * GRP-13, ADR 0051 (décision 11) : vrai si le journal de ce groupe a été jugé « intégrité compromise » pendant la
 * session ; rien n'est lu pour cela (AUTH-52) : le verdict vient de l'ouverture du groupe. `null` pour une directe.
 */
export function useGroupCompromised(conversationId: string | null): boolean {
  const standing = useGroupStanding(conversationId)
  return conversationId !== null && standing?.state === 'compromised'
}
