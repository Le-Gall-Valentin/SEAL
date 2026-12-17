import { twelveHourClock, type DateStyle } from '@/shared/i18n'

const FORMATS = new Map<string, Intl.DateTimeFormat>()

function cached(key: string, create: () => Intl.DateTimeFormat): Intl.DateTimeFormat {
  let format = FORMATS.get(key)
  if (format === undefined) {
    format = create()
    FORMATS.set(key, format)
  }
  return format
}

/**
 * ACC-08, Parametres-Tablette : « 17 déc. 2026, 14 h 05 », à l'heure locale ; la langue et le format de l'heure suivent
 * les préférences (ACC-05). Le français canadien donne « 14 h 05 », celui de la maquette ; en 12 h, l'heure est
 * « 2:05 PM » dans les deux langues, comme dans le reste de SEAL (Parametres-Telephone-Preferences).
 */
export function eventDateLabel(at: Date, style: DateStyle): string {
  const locale = style.language === 'fr' ? 'fr-CA' : 'en'
  if (style.timeFormat === 'h12') {
    const day = cached(`${locale}/day`, () =>
      Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    )
    return `${day.format(at)}, ${twelveHourClock(at)}`
  }
  const dayAndTime = cached(`${locale}/h24`, () =>
    Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: false,
    }),
  )
  return dayAndTime.format(at)
}
