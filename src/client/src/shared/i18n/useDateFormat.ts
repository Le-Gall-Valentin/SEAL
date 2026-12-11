import { useMemo } from 'react'
import { useDateStyle } from './LanguageProvider'

/**
 * ACC-05, ADR 0056 (décision 2) : un `Intl.DateTimeFormat` dans la langue courante, recréé seulement quand la langue ou
 * les options changent. Les options sont une constante du module appelant, pour garder la même référence.
 */
export function useDateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const { language } = useDateStyle()
  return useMemo(() => new Intl.DateTimeFormat(language, options), [language, options])
}
