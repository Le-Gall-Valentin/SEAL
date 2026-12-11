import { createContext, use } from 'react'
import type { Preferences } from '../api/IPreferencesApi'
import { DEFAULT_PREFERENCES } from './defaults'

const CurrentPreferences = createContext<Preferences>(DEFAULT_PREFERENCES)

/** ACC-05 : préférences appliquées, fournies par app ; les défauts sans fournisseur. */
export const CurrentPreferencesProvider = CurrentPreferences

/** ACC-05 : préférences appliquées à l'interface (envoi, notifications…). */
export function useCurrentPreferences(): Preferences {
  return use(CurrentPreferences)
}
