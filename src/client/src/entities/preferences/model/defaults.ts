import type { Preferences } from '../api/IPreferencesApi'

/** ADR 0056 (décision 3) : valeurs d'un compte qui n'a rien réglé, et de l'application avant la connexion. */
export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  language: 'fr',
  textSize: 'normal',
  density: 'comfortable',
  sendWith: 'enter',
  timeFormat: 'h24',
  notifications: { desktop: false, sound: true, preview: false },
  lockAfterMinutes: 15,
}
