import { describe, expect, it } from 'vitest'
import { base64url, isoMillis, lowercaseUuid } from './schemas'

describe('shared/api : schémas des réponses (SEC-01)', () => {
  it('SEC-01 : base64url d’exactement n octets, sans remplissage', () => {
    expect(base64url(16).safeParse('A'.repeat(22)).success).toBe(true)
    expect(base64url(16).safeParse('A'.repeat(21)).success).toBe(false)
    expect(base64url(16).safeParse('A'.repeat(20) + '==').success).toBe(false)
    expect(base64url(32).safeParse('+'.repeat(43)).success).toBe(false)
  })

  it('SEC-01 : seul l’UUID en minuscules passe', () => {
    expect(lowercaseUuid.safeParse('0192f7a1-ffff-7000-8000-00000000a11c').success).toBe(true)
    expect(lowercaseUuid.safeParse('0192F7A1-FFFF-7000-8000-00000000A11C').success).toBe(false)
  })

  it('NR-03 : une date ISO 8601 à la milliseconde au plus devient des millisecondes ; plus fine, elle est refusée', () => {
    expect(isoMillis.parse('2026-12-02T10:00:00Z')).toBe(Date.parse('2026-12-02T10:00:00Z'))
    expect(isoMillis.parse('2026-12-02T10:00:00.5Z')).toBe(Date.parse('2026-12-02T10:00:00.500Z'))
    expect(isoMillis.safeParse('2026-12-02T10:00:00.1234Z').success).toBe(false)
    expect(isoMillis.safeParse('2026-12-02T10:00:00+01:00').success).toBe(false)
  })
})
