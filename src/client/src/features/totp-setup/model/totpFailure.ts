import { type ErrorCode, type FormFailure, failureOf } from '@/shared/lib'

/**
 * Refus d'un geste du TOTP : code faux, QR expiré (ADR 0055, décision 14), mode sudo à rouvrir, ou échec commun d'un
 * formulaire.
 */
export type TotpFailure =
  | { readonly kind: 'invalid-code' }
  | { readonly kind: 'qr-expired' }
  | { readonly kind: 'reauth-required' }
  | FormFailure

const BY_CODE: ReadonlyMap<ErrorCode, TotpFailure> = new Map<ErrorCode, TotpFailure>([
  ['INVALID_CODE', { kind: 'invalid-code' }],
  ['CODE_EXPIRED', { kind: 'qr-expired' }],
  ['REAUTH_REQUIRED', { kind: 'reauth-required' }],
])

export function totpFailureOf(error: unknown): TotpFailure {
  const failure = failureOf(error)
  return failure.kind === 'refused'
    ? (BY_CODE.get(failure.code) ?? { kind: 'unexpected' })
    : failure
}
