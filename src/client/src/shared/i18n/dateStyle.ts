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

/** AM et PM de la maquette, dans les deux langues (Parametres-Telephone-Preferences). */
const DAY_PERIOD = new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: true })

const two = (value: number) => String(value).padStart(2, '0')

/** ACC-05 : heure en 12 h, « 2:32 PM » dans les deux langues, à l'heure locale (Parametres-Telephone-Preferences). */
export function twelveHourClock(date: Date, withSeconds = false): string {
  const hours = date.getHours()
  const tail = withSeconds ? `:${two(date.getSeconds())}` : ''
  const period = DAY_PERIOD.formatToParts(date).find((part) => part.type === 'dayPeriod')?.value
  return `${String(hours % 12 === 0 ? 12 : hours % 12)}:${two(date.getMinutes())}${tail} ${period ?? ''}`
}
