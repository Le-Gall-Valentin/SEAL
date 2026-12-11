import { createContext, use, useCallback, useMemo, type ReactNode } from 'react'
import { DEFAULT_DATE_STYLE, type DateStyle, type TimeFormat } from './dateStyle'
import type { Language, Messages, ParamsOf, Texts } from './messages'
import { translate } from './translate'

const LanguageContext = createContext<Language>('fr')
const DateStyleContext = createContext<DateStyle>(DEFAULT_DATE_STYLE)

interface LanguageProviderProps {
  readonly language: Language
  /** ACC-05 : format de l'heure ; 24 h par défaut. */
  readonly timeFormat?: TimeFormat
  readonly children: ReactNode
}

/** Langue courante de l'interface et format de l'heure, montés par app ; le français en 24 h sans fournisseur. */
export function LanguageProvider({
  language,
  timeFormat = 'h24',
  children,
}: LanguageProviderProps) {
  const style = useMemo(() => ({ language, timeFormat }), [language, timeFormat])
  return (
    <LanguageContext value={language}>
      <DateStyleContext value={style}>{children}</DateStyleContext>
    </LanguageContext>
  )
}

/** ACC-05 : langue et format de l'heure des dates affichées. */
export function useDateStyle(): DateStyle {
  return use(DateStyleContext)
}

/**
 * Fonction t() typée sur les clés et les paramètres des textes d'une tranche, dans la langue courante (ADR 0017). Sa
 * référence ne change qu'avec la langue ou les textes : elle peut figurer dans les dépendances d'un effet.
 */
export function useMessages<Fr extends Texts>(messages: Messages<Fr>) {
  const language = use(LanguageContext)
  return useCallback(
    <Key extends Extract<keyof Fr, string>>(key: Key, ...params: ParamsOf<Fr[Key]>): string =>
      translate(messages, language, key, params[0]),
    [messages, language],
  )
}
