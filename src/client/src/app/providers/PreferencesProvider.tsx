import { type ReactNode, useLayoutEffect } from 'react'
import {
  CurrentPreferencesProvider,
  DEFAULT_PREFERENCES,
  type Theme,
  usePreferences,
} from '@/entities/preferences'
import { useCurrentAccount } from '@/entities/session'
import { LanguageProvider } from '@/shared/i18n'
import { useMediaQuery } from '@/shared/lib'

const DARK_SCHEME = '(prefers-color-scheme: dark)'

/** ACC-05 : « Système » suit le réglage du système, en direct. */
function useResolvedTheme(theme: Theme): 'light' | 'dark' {
  const systemDark = useMediaQuery(DARK_SCHEME)
  if (theme === 'system') {
    return systemDark ? 'dark' : 'light'
  }
  return theme
}

/**
 * ACC-05, ADR 0056 : applique les préférences du compte actif à toute l'interface : thème, taille du texte et densité
 * sur <html>, langue et format de l'heure par LanguageProvider. Un anonyme, ou un compte en attente, garde les
 * défauts sans requête ; les préférences sont relues au retour du focus.
 */
export function PreferencesProvider({ children }: { readonly children: ReactNode }) {
  const account = useCurrentAccount().data
  const { data } = usePreferences(account?.status === 'ACTIVE')
  const preferences =
    account?.status === 'ACTIVE' ? (data ?? DEFAULT_PREFERENCES) : DEFAULT_PREFERENCES
  const theme = useResolvedTheme(preferences.theme)

  // Avant la peinture : aucun éclair du thème précédent.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.textSize = preferences.textSize
    root.dataset.density = preferences.density
    root.lang = preferences.language
  }, [theme, preferences.textSize, preferences.density, preferences.language])

  return (
    <CurrentPreferencesProvider value={preferences}>
      <LanguageProvider language={preferences.language} timeFormat={preferences.timeFormat}>
        {children}
      </LanguageProvider>
    </CurrentPreferencesProvider>
  )
}
