import { type ReactNode, useLayoutEffect } from 'react'
import {
  CurrentPreferencesProvider,
  CurrentPrivacyProvider,
  DEFAULT_PREFERENCES,
  DEFAULT_PRIVACY,
  type Theme,
  usePreferences,
  usePrivacy,
} from '@/entities/preferences'
import { useCurrentAccount } from '@/entities/session'
import { LanguageProvider } from '@/shared/i18n'
import { useMediaQuery, useSettingsSync } from '@/shared/lib'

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
 * sur <html>, langue et format de l'heure par LanguageProvider ; ACC-06, la confidentialité par son contexte. Un anonyme, ou un compte en attente, garde les
 * défauts sans requête ; les préférences sont relues au retour du focus et après un enregistrement dans un autre onglet.
 */
export function PreferencesProvider({ children }: { readonly children: ReactNode }) {
  // ADR 0056 (décision 20) : un réglage enregistré dans un autre onglet est relu ici.
  useSettingsSync()
  const active = useCurrentAccount().data?.status === 'ACTIVE'
  const { data } = usePreferences(active)
  const preferences = active ? (data ?? DEFAULT_PREFERENCES) : DEFAULT_PREFERENCES
  // ACC-06, NR-04 : tant que la confidentialité d'un compte actif n'est pas lue, rien n'est supposé (échec fermé).
  const privacyData = usePrivacy(active).data
  const privacy = active ? (privacyData ?? null) : DEFAULT_PRIVACY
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
      <CurrentPrivacyProvider value={privacy}>
        <LanguageProvider language={preferences.language} timeFormat={preferences.timeFormat}>
          {children}
        </LanguageProvider>
      </CurrentPrivacyProvider>
    </CurrentPreferencesProvider>
  )
}
