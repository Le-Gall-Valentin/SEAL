import { type ErrorCode, failureOf, type FormFailure } from '@/shared/lib'

/** Refus du changement de mot de passe (ACC-01, CDC 14.2). */
export type PasswordChangeFailure =
  | { readonly kind: 'invalid-current' }
  | { readonly kind: 'weak' }
  | { readonly kind: 'compromised' }
  | { readonly kind: 'reauth-required' }
  | FormFailure

const BY_CODE: ReadonlyMap<ErrorCode, PasswordChangeFailure> = new Map<
  ErrorCode,
  PasswordChangeFailure
>([
  ['INVALID_CREDENTIALS', { kind: 'invalid-current' }],
  ['PASSWORD_TOO_WEAK', { kind: 'weak' }],
  ['PASSWORD_COMPROMISED', { kind: 'compromised' }],
  ['REAUTH_REQUIRED', { kind: 'reauth-required' }],
])

export function passwordChangeFailureOf(error: unknown): PasswordChangeFailure {
  const failure = failureOf(error)
  return failure.kind === 'refused'
    ? (BY_CODE.get(failure.code) ?? { kind: 'unexpected' })
    : failure
}
