import { describe, expect, it } from 'vitest'
import { deviceKind, lastActivityOf, sessionLabel } from './lastActivity'

const NOW = Date.parse('2026-12-09T15:00:00Z')

describe('entities/account-session : affichage d’une session', () => {
  it('AUTH-54 : « Active maintenant » sous une minute, puis « il y a N min »', () => {
    expect(lastActivityOf(new Date(NOW - 30_000), NOW)).toEqual({ kind: 'now' })
    expect(lastActivityOf(new Date(NOW + 5_000), NOW)).toEqual({ kind: 'now' })
    expect(lastActivityOf(new Date(NOW - 12 * 60_000 - 10_000), NOW)).toEqual({
      kind: 'minutes',
      minutes: 12,
    })
  })

  it('AUTH-54 : « Firefox · Windows », une partie seule, ou rien de reconnu', () => {
    expect(sessionLabel('Firefox', 'Windows')).toBe('Firefox · Windows')
    expect(sessionLabel(null, 'Linux')).toBe('Linux')
    expect(sessionLabel('Chrome', null)).toBe('Chrome')
    expect(sessionLabel(null, null)).toBeNull()
  })

  it('AUTH-54 : téléphone pour iOS et Android, ordinateur sinon', () => {
    expect(deviceKind('iOS')).toBe('phone')
    expect(deviceKind('Android')).toBe('phone')
    expect(deviceKind('macOS')).toBe('desktop')
    expect(deviceKind(null)).toBe('desktop')
  })
})
