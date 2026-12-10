import { type ErrorCode, failureOf, type FormFailure } from '@/shared/lib'

/** ACC-07 : l'identifiant ressaisi, normalisé comme le serveur (NFC, minuscules), est-il celui du compte ? */
export function usernameConfirmed(typed: string, username: string): boolean {
  return typed.normalize('NFC').toLowerCase() === username
}

/** Refus de la suppression : mot de passe faux (sous son champ), mode sudo absent, ou alerte du formulaire. */
export type DeletionFailure =
  { readonly kind: 'invalid-password' } | { readonly kind: 'reauth-required' } | FormFailure

const BY_CODE: ReadonlyMap<ErrorCode, DeletionFailure> = new Map<ErrorCode, DeletionFailure>([
  ['INVALID_CREDENTIALS', { kind: 'invalid-password' }],
  ['REAUTH_REQUIRED', { kind: 'reauth-required' }],
])

export function deletionFailureOf(error: unknown): DeletionFailure {
  const failure = failureOf(error)
  return failure.kind === 'refused'
    ? (BY_CODE.get(failure.code) ?? { kind: 'unexpected' })
    : failure
}

/** Le serveur refuse tant qu'un groupe reste (ADR 0055, décision 10). */
export function isStaleGroups(error: unknown): boolean {
  const failure = failureOf(error)
  return failure.kind === 'refused' && failure.code === 'STALE_GROUP_STATE'
}

/** Groupe déjà quitté ou disparu : l'état voulu est atteint (ADR 0041, point 4). */
export function isGone(error: unknown): boolean {
  const failure = failureOf(error)
  return failure.kind === 'refused' && failure.code === 'NOT_FOUND'
}

/** Essais de DELETE : le premier sonde (mode sudo, identifiant, groupes), puis un départ des groupes, puis un relu. */
export const DELETE_ATTEMPTS = 3

/**
 * ACC-07, ADR 0055 (décision 10) : DELETE /account, puis, sur 409 STALE_GROUP_STATE, un LEAVE signé par groupe et un
 * nouvel essai ; la liste des groupes est relue avant chaque passe. Le premier DELETE sert de sonde : le serveur
 * vérifie le mode sudo et l'identifiant avant les groupes, si bien qu'aucun groupe n'est quitté pour une suppression
 * que le serveur refuserait de toute façon.
 */
export async function deleteLeavingGroups(steps: {
  readonly deleteAccount: () => Promise<void>
  readonly activeGroups: () => Promise<readonly string[]>
  readonly leave: (conversationId: string) => Promise<void>
}): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await steps.deleteAccount()
      return
    } catch (error) {
      if (!isStaleGroups(error) || attempt === DELETE_ATTEMPTS) {
        throw error
      }
    }
    for (const conversationId of await steps.activeGroups()) {
      try {
        await steps.leave(conversationId)
      } catch (error) {
        if (!isGone(error)) {
          throw error
        }
      }
    }
  }
}
