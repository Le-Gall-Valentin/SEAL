import type { Language } from './messages'

/** ACC-05 : format de l'heure (Parametres-Telephone-Preferences, « 24 h » et « 12 h »). */
export type TimeFormat = 'h24' | 'h12'

/** ACC-05, ADR 0056 : langue et format de l'heure des dates affichées. */
export interface DateStyle {
  readonly language: Language
  readonly timeFormat: TimeFormat
}

/** Style par défaut, celui de la maquette : français, 24 h. */
export const DEFAULT_DATE_STYLE: DateStyle = { language: 'fr', timeFormat: 'h24' }
