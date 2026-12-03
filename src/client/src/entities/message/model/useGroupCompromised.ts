import { useQuery } from '@tanstack/react-query'
import { groupVerdictKey } from './groupOpsCache'

/**
 * GRP-13, ADR 0051 (décision 11) : vrai si le journal de ce groupe a été jugé « intégrité compromise » pendant la
 * session ; rien n'est lu pour cela (AUTH-52) : le verdict vient de l'ouverture du groupe. `null` pour une directe.
 */
export function useGroupCompromised(conversationId: string | null): boolean {
  const verdict = useQuery<string>({
    queryKey: groupVerdictKey(conversationId ?? ''),
    queryFn: () => Promise.reject(new Error('verdict calculé à l’ouverture du groupe')),
    enabled: false,
    staleTime: Number.POSITIVE_INFINITY,
  })
  return conversationId !== null && verdict.data === 'compromised'
}
