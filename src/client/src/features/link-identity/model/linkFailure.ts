import { type ErrorCode, failureOf, type FormFailure } from '@/shared/lib'

/**
 * Refus de lier ou de délier (ACC-04, CDC 14.2). « linked-here » : au départ d'une liaison, le fournisseur est déjà lié
 * à ce compte (lié entre-temps depuis un autre onglet) ; les méthodes sont relues, sans alerte.
 */
export type LinkFailure =
  | { readonly kind: 'linked-here' }
  | { readonly kind: 'last-method' }
  | { readonly kind: 'reauth-required' }
  | { readonly kind: 'gone' }
  | FormFailure

const BY_CODE: ReadonlyMap<ErrorCode, LinkFailure> = new Map<ErrorCode, LinkFailure>([
  ['OAUTH_ALREADY_LINKED', { kind: 'linked-here' }],
  ['LAST_LOGIN_METHOD', { kind: 'last-method' }],
  ['REAUTH_REQUIRED', { kind: 'reauth-required' }],
  ['NOT_FOUND', { kind: 'gone' }],
])

export function linkFailureOf(error: unknown): LinkFailure {
  const failure = failureOf(error)
  return failure.kind === 'refused'
    ? (BY_CODE.get(failure.code) ?? { kind: 'unexpected' })
    : failure
}
