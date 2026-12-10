import { refusedAccountField, usernameRefusalReason } from '@/entities/account'
import { ApiError, type ErrorCode, failureOf } from '@/shared/lib'

/** Refus de l'inscription, rattaché à son champ quand il en a un (ADR 0024, point 9). */
export type RegisterFailure =
  | { readonly kind: 'username'; readonly reason: 'taken' | 'invalid' | 'reserved' }
  | { readonly kind: 'email' }
  | { readonly kind: 'displayName' }
  | { readonly kind: 'password' }
  | { readonly kind: 'compromised' }
  | { readonly kind: 'rate-limited'; readonly minutes: number }
  | { readonly kind: 'network' }
  | { readonly kind: 'unexpected' }

/** Refus attendus de POST /api/v1/auth/register (CDC, section 14.6 ; ADR 0019) ; tout autre est inattendu. */
const BY_CODE: ReadonlyMap<ErrorCode, RegisterFailure> = new Map<ErrorCode, RegisterFailure>([
  ['PASSWORD_TOO_WEAK', { kind: 'password' }],
  ['PASSWORD_COMPROMISED', { kind: 'compromised' }],
])

/** VALIDATION_FAILED : champ en erreur, sans sa valeur (ADR 0010). */
function fieldFailure(fields: readonly string[]): RegisterFailure {
  const field = refusedAccountField(fields)
  switch (field) {
    case 'email':
      return { kind: 'email' }
    case 'displayName':
      return { kind: 'displayName' }
    case 'username':
      return { kind: 'username', reason: 'invalid' }
    case null:
      return { kind: 'unexpected' }
  }
}

export function registerFailureOf(error: unknown): RegisterFailure {
  const failure = failureOf(error)
  if (failure.kind !== 'refused') {
    return failure
  }
  if (failure.code === 'VALIDATION_FAILED') {
    return error instanceof ApiError ? fieldFailure(error.fields) : { kind: 'unexpected' }
  }
  const reason = usernameRefusalReason(failure.code)
  if (reason !== null) {
    return { kind: 'username', reason }
  }
  return BY_CODE.get(failure.code) ?? { kind: 'unexpected' }
}
