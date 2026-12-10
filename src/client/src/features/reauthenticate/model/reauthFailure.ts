import { type ErrorCode, failureOf, type FormFailure } from '@/shared/lib'

/** Refus de la ré-authentification par mot de passe ou par code (AUTH-55, ADR 0035, ADR 0055 décision 14). */
export type ReauthFailure =
  { readonly kind: 'invalid-password' } | { readonly kind: 'invalid-code' } | FormFailure

// ADR 0034 : un mauvais mot de passe, ou un compte sans mot de passe, répond INVALID_CREDENTIALS ; ADR 0055
// (décision 14) : un code de l'application faux, rejoué, ou un code de secours, INVALID_CODE.
const BY_CODE: ReadonlyMap<ErrorCode, ReauthFailure> = new Map<ErrorCode, ReauthFailure>([
  ['INVALID_CREDENTIALS', { kind: 'invalid-password' }],
  ['INVALID_CODE', { kind: 'invalid-code' }],
])

export function reauthFailureOf(error: unknown): ReauthFailure {
  const failure = failureOf(error)
  if (failure.kind !== 'refused') {
    return failure
  }
  return BY_CODE.get(failure.code) ?? { kind: 'unexpected' }
}
