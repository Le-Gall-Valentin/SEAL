import type { QueryClient } from '@tanstack/react-query'

export const AUTHORITY_QUERY_KEY = ['authority'] as const

/** KEY-11 (audit F3) : clients de requêtes dont une liste mal signée a bloqué l'application, pour la page entière. */
const INVALID = new WeakSet<QueryClient>()

/** KEY-11, ADR 0049 (décision 8) : bloque l'application, et pour la page entière. */
export function blockOnInvalidList(client: QueryClient): void {
  INVALID.add(client)
  client.setQueryData(AUTHORITY_QUERY_KEY, 'invalid')
}

/** KEY-11, ADR 0049 (décision 8) : vrai si une liste mal signée a bloqué l'application ; aucune relecture ne le lève. */
export function revocationListInvalid(client: QueryClient): boolean {
  return INVALID.has(client)
}
