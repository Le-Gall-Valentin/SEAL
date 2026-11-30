import { MAX_BODY_CODE_POINTS } from '@/shared/crypto'

/** Ce que le composeur peut faire d'un brouillon. */
export type DraftCheck = 'empty' | 'too_long' | 'ok'

/**
 * CDC 7.3, ADR 0048 (décision 2) : un brouillon d'espaces seuls ne part pas ; au-delà de 4 000 points de code après
 * NFC, au même compte que le scellement (shared/crypto), il est refusé avant d'être scellé.
 */
export function checkDraft(draft: string): DraftCheck {
  if (draft.trim() === '') {
    return 'empty'
  }
  return Array.from(draft.normalize('NFC')).length > MAX_BODY_CODE_POINTS ? 'too_long' : 'ok'
}
