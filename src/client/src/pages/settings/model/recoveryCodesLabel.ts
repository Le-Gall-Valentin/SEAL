/** Texte de la pastille selon le nombre de codes de secours restants (AUTH-43, ADR 0055 décision 14). */
export type RecoveryCodesLabel = 'totpCodesNone' | 'totpCodesOne' | 'totpCodesMany'

export function recoveryCodesLabel(left: number): RecoveryCodesLabel {
  if (left === 0) {
    return 'totpCodesNone'
  }
  return left === 1 ? 'totpCodesOne' : 'totpCodesMany'
}
