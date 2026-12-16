import { z } from 'zod'
import { request } from '@/shared/api'
import type { IPreferencesApi, Preferences } from './IPreferencesApi'

const PATH = '/api/v1/account/preferences'

/** SEC-01 : réponse fermée, valeurs dans leurs listes (ADR 0056, décision 3). */
export const PREFERENCES: z.ZodType<Preferences> = z.strictObject({
  theme: z.enum(['system', 'light', 'dark']),
  language: z.enum(['fr', 'en']),
  textSize: z.enum(['small', 'normal', 'large']),
  density: z.enum(['comfortable', 'compact']),
  sendWith: z.enum(['enter', 'ctrlEnter']),
  timeFormat: z.enum(['h24', 'h12']),
  notifications: z.strictObject({ desktop: z.boolean(), sound: z.boolean(), preview: z.boolean() }),
  lockAfterMinutes: z.union([z.literal(1), z.literal(5), z.literal(15)]),
})

/** Adaptateur HTTP du port IPreferencesApi. */
export const preferencesApi: IPreferencesApi = {
  preferences(signal) {
    return request(PATH, PREFERENCES, signal ? { signal } : {})
  },
  save(preferences) {
    return request(PATH, PREFERENCES, { method: 'PUT', body: preferences })
  },
}
