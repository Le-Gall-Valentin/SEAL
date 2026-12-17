import type { DateStyle } from '@/shared/i18n'

const FORMATS = new Map<string, Intl.DateTimeFormat>()

/**
 * ACC-08, Parametres-Tablette : « 17 déc. 2026, 14 h 05 », à l'heure locale ; la langue et le format de l'heure suivent
 * les préférences (ACC-05). Le français canadien donne « 14 h 05 », celui de la maquette.
 */
export function eventDateLabel(at: Date, style: DateStyle): string {
  const locale = style.language === 'fr' ? 'fr-CA' : 'en'
  const key = `${locale}/${style.timeFormat}`
  let format = FORMATS.get(key)
  if (format === undefined) {
    format = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: style.timeFormat === 'h12',
    })
    FORMATS.set(key, format)
  }
  return format.format(at)
}
