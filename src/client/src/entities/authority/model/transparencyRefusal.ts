import { ApiError, isMfaRequired, isUnauthenticated } from '@/shared/lib'

/**
 * KEY-15, ADR 0059 (décision 10) : vrai si le serveur a répondu, mais refusé une preuve qu'un serveur honnête donne
 * toujours (tailles qu'il vient de signer), ou servi une réponse hors du schéma. Une panne (réseau, 5xx, 429) n'est
 * pas un refus, ni une session expirée ou un second facteur attendu, que les gardes de session traitent ; une erreur
 * locale non plus.
 */
export function isServerRefusal(error: unknown): boolean {
  if (!(error instanceof ApiError) || isUnauthenticated(error) || isMfaRequired(error)) {
    return false
  }
  return error.status < 500 && error.status !== 429
}
