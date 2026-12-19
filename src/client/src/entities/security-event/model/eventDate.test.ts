import { describe, expect, it } from 'vitest'
import { eventDateLabel } from './eventDate'

// Heure locale du navigateur : la date est construite dans le fuseau du test.
const AT = new Date(2026, 11, 17, 14, 5)
const NIGHT = new Date(2026, 11, 17, 3, 12)

describe('entities/security-event : date d’un événement (ACC-08, Parametres-Tablette)', () => {
  it('ACC-08 : « 17 déc. 2026, 14 h 05 », comme la maquette', () => {
    expect(eventDateLabel(AT, { language: 'fr', timeFormat: 'h24' })).toBe('17 déc. 2026, 14 h 05')
    expect(eventDateLabel(NIGHT, { language: 'fr', timeFormat: 'h24' })).toBe(
      '17 déc. 2026, 3 h 12',
    )
  })

  it('ACC-05 : la langue et le format de l’heure choisis s’appliquent', () => {
    expect(eventDateLabel(AT, { language: 'en', timeFormat: 'h24' })).toBe('Dec 17, 2026, 14:05')
    expect(eventDateLabel(AT, { language: 'en', timeFormat: 'h12' })).toBe('Dec 17, 2026, 2:05 PM')
  })

  it('ACC-05 : en 12 h, « 2:05 PM » dans les deux langues, comme le reste de SEAL (Parametres-Telephone-Preferences)', () => {
    expect(eventDateLabel(AT, { language: 'fr', timeFormat: 'h12' })).toBe('17 déc. 2026, 2:05 PM')
    expect(eventDateLabel(NIGHT, { language: 'fr', timeFormat: 'h12' })).toBe(
      '17 déc. 2026, 3:12 AM',
    )
    expect(
      eventDateLabel(new Date(2026, 11, 17, 0, 7), { language: 'en', timeFormat: 'h12' }),
    ).toBe('Dec 17, 2026, 12:07 AM')
  })
})
