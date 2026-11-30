import { describe, expect, it } from 'vitest'
import { checkDraft } from './composerRules'

describe('features/send-message : règles du composeur (7.3, ADR 0048)', () => {
  it('7.5 : un brouillon vide ou fait d’espaces ne part pas', () => {
    expect(checkDraft('')).toBe('empty')
    expect(checkDraft(' \n\t ')).toBe('empty')
    expect(checkDraft('Salut')).toBe('ok')
  })

  it('7.3 : 4 000 points de code après NFC passent, au même compte que shared/crypto ; un de plus est refusé', () => {
    expect(checkDraft('é'.repeat(4000))).toBe('ok')
    expect(checkDraft('😀'.repeat(4000))).toBe('ok')
    expect(checkDraft('a'.repeat(4001))).toBe('too_long')
    expect(checkDraft('😀'.repeat(4001))).toBe('too_long')
  })
})
