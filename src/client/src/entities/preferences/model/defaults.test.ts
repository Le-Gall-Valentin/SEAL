import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES } from './defaults'

describe('entities/preferences : défauts (ACC-05, ADR 0056)', () => {
  it('ACC-05, ACC-06, ADR 0056 (décision 3) : défauts du serveur', () => {
    expect(DEFAULT_PREFERENCES).toEqual({
      theme: 'system',
      language: 'fr',
      textSize: 'normal',
      density: 'comfortable',
      sendWith: 'enter',
      timeFormat: 'h24',
      notifications: { desktop: false, sound: true, preview: false },
      lockAfterMinutes: 15,
    })
  })
})
