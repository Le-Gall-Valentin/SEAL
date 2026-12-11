import { DEFAULT_DATE_STYLE, type DateStyle, type Language } from '@/shared/i18n'
import type { MessageStatus } from './receptionRules'
import type { MessageView } from './verifyIncoming'

/** États du composant Sceau de la maquette ; `null` : aucun sceau (gris, `undecryptable`). */
export type SealState = 'verifie' | 'attente' | 'modifiee' | 'echec'

const HOUR_MS = 60 * 60 * 1000
const WEEK_DAYS = 7

/** Formats de date d'une langue, créés une fois (ACC-05). */
function formats(language: Language) {
  return {
    weekdayLong: new Intl.DateTimeFormat(language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
    weekdayLongYear: new Intl.DateTimeFormat(language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    weekdayShort: new Intl.DateTimeFormat(language, { weekday: 'short' }),
    dateShort: new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }),
    dateShortYear: new Intl.DateTimeFormat(language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  }
}

const FORMATS = { fr: formats('fr'), en: formats('en') } as const

/** « Aujourd’hui », « Hier », « Today », « Yesterday » : les mots du jour viennent d'Intl, jamais du code (ADR 0017). */
const RELATIVE = {
  fr: new Intl.RelativeTimeFormat('fr', { numeric: 'auto' }),
  en: new Intl.RelativeTimeFormat('en', { numeric: 'auto' }),
} as const

function relativeDay(daysAgo: 0 | 1, language: Language): string {
  const word = RELATIVE[language].format(-daysAgo, 'day')
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/** AM et PM de la maquette, dans les deux langues (Parametres-Telephone-Preferences). */
const DAY_PERIOD = new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: true })

const two = (value: number) => String(value).padStart(2, '0')

/** ACC-05 : heure en 12 h, « 2:32 PM » dans les deux langues (Parametres-Telephone-Preferences). */
function twelveHour(date: Date, seconds: boolean): string {
  const hours = date.getHours()
  const tail = seconds ? `:${two(date.getSeconds())}` : ''
  const period = DAY_PERIOD.formatToParts(date).find((part) => part.type === 'dayPeriod')?.value
  return `${String(hours % 12 === 0 ? 12 : hours % 12)}:${two(date.getMinutes())}${tail} ${period ?? ''}`
}

/** Jours de calendrier, à l'heure locale, entre `at` et `now` (0 : le même jour). */
function daysBetween(at: number, now: number): number {
  const day = (time: number) => {
    const date = new Date(time)
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  }
  return Math.round((day(now) - day(at)) / (24 * HOUR_MS))
}

const sameYear = (at: number, now: number) =>
  new Date(at).getFullYear() === new Date(now).getFullYear()

/**
 * Maquette Conv-Ordinateur : « 13 h 02 », « 9 h 25 », à l'heure locale du navigateur ; « 09:25 » en anglais, comme la
 * date du sceau ; « 1:02 PM » en 12 h (ACC-05).
 */
export function clockLabel(at: number, style: DateStyle = DEFAULT_DATE_STYLE): string {
  const date = new Date(at)
  if (style.timeFormat === 'h12') {
    return twelveHour(date, false)
  }
  return style.language === 'fr'
    ? `${String(date.getHours())} h ${two(date.getMinutes())}`
    : `${two(date.getHours())}:${two(date.getMinutes())}`
}

/** Maquette Signes : mois abrégés de la date du sceau. */
const SHORT_MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const

/** Maquette Signes : date du sceau, « 5 nov. 2026 · 13:02:41 », à l'heure locale ; `at` est le serverReceivedAt signé. */
export function sealDateLabel(at: number, style: DateStyle = DEFAULT_DATE_STYLE): string {
  const date = new Date(at)
  const day =
    style.language === 'fr'
      ? `${String(date.getDate())} ${SHORT_MONTHS[date.getMonth()] ?? ''} ${String(date.getFullYear())}`
      : FORMATS.en.dateShortYear.format(date)
  const time =
    style.timeFormat === 'h12'
      ? twelveHour(date, true)
      : `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
  return `${day} · ${time}`
}

/** Maquette Conv-Ordinateur : séparateur de jour du fil, « Aujourd’hui », « Hier », puis « lundi 23 novembre ». */
export function dayLabel(at: number, now: number, style: DateStyle = DEFAULT_DATE_STYLE): string {
  const days = daysBetween(at, now)
  if (days <= 0) {
    return relativeDay(0, style.language)
  }
  if (days === 1) {
    return relativeDay(1, style.language)
  }
  const format = FORMATS[style.language]
  return (sameYear(at, now) ? format.weekdayLong : format.weekdayLongYear).format(at)
}

/**
 * CNV-04, maquette Conv-Ordinateur : heure d'une ligne de la liste, « 25 min » sous une heure, « 13 h 02 » le jour
 * même, « Hier », le jour abrégé (« dim. ») dans la semaine, puis « 23 nov. ». Une date à venir se lit comme maintenant.
 */
export function listTime(at: number, now: number, style: DateStyle = DEFAULT_DATE_STYLE): string {
  const elapsed = Math.max(0, now - at)
  if (elapsed < HOUR_MS) {
    return `${String(Math.max(1, Math.floor(elapsed / 60_000)))} min`
  }
  const days = daysBetween(at, now)
  if (days <= 0) {
    return clockLabel(at, style)
  }
  if (days === 1) {
    return relativeDay(1, style.language)
  }
  const format = FORMATS[style.language]
  if (days < WEEK_DAYS) {
    return format.weekdayShort.format(at)
  }
  return (sameYear(at, now) ? format.dateShort : format.dateShortYear).format(at)
}

/**
 * CDC 7.7, maquette Etats-Securite (ADR 0048, décision 10) : le sceau de chaque état. Une anomalie garde le sceau
 * vérifié, sa signature étant valide, sous l'avertissement ambre ; « Clé modifiée » est réservé à `key_changed`.
 */
export function sealOf(status: MessageStatus): SealState | null {
  switch (status) {
    case 'verified':
    case 'replayed':
    case 'gap':
    case 'clock_skew':
    case 'recipients_mismatch':
      return 'verifie'
    case 'pending':
      return 'attente'
    case 'key_changed':
      return 'modifiee'
    case 'signature_invalid':
    case 'integrity_failed':
      return 'echec'
    case 'undecryptable':
      return null
  }
}

/** CNV-05 : un élément du fil, séparateur de jour ou groupe de messages consécutifs d'un même auteur vérifié. */
export type ThreadItem =
  | { readonly kind: 'day'; readonly key: string; readonly label: string }
  | {
      readonly kind: 'group'
      readonly key: string
      /** Auteur vérifié ; `null` pour un message en attente ou refusé. */
      readonly senderId: string | null
      readonly mine: boolean
      readonly messages: readonly MessageView[]
    }

/**
 * CNV-05, maquette Conv-Ordinateur : le fil, trié par `serverSeq`, découpé par jour et en groupes de messages
 * consécutifs du même auteur vérifié. Un message hors de `verified` (en attente, refusé, en anomalie, clé modifiée)
 * forme son propre groupe, avec son avertissement ; un message sans auteur vérifié n'est jamais « le sien ».
 */
export function threadItems(
  messages: readonly MessageView[],
  me: string,
  now: number,
  style: DateStyle = DEFAULT_DATE_STYLE,
): ThreadItem[] {
  const own = me.toLowerCase()
  const items: ThreadItem[] = []
  let day: string | null = null
  let group: { senderId: string | null; mine: boolean; messages: MessageView[] } | null = null
  let groupOpen = false
  for (const message of messages) {
    const label = dayLabel(message.serverReceivedAt, now, style)
    if (label !== day) {
      day = label
      groupOpen = false
      items.push({ kind: 'day', key: `day-${String(message.serverSeq)}`, label })
    }
    const senderId = message.senderId
    const plain = message.status === 'verified' && senderId !== null
    if (groupOpen && plain && group !== null && group.senderId === senderId) {
      group.messages.push(message)
      continue
    }
    group = {
      senderId,
      mine: senderId !== null && senderId.toLowerCase() === own,
      messages: [message],
    }
    // 7.7 étape 2 : un messageId peut revenir (rejeu) ; le serverSeq, lui, est unique.
    items.push({ kind: 'group', key: `group-${String(message.serverSeq)}`, ...group })
    groupOpen = plain
  }
  return items
}

/**
 * CDC 7.7 (gap), maquette Etats-Securite (« entre 12 h 31 et 12 h 40 ») : le trou va du message chargé précédent du
 * même auteur à celui-ci ; sans précédent chargé, rien.
 */
export function gapBounds(
  messages: readonly MessageView[],
  message: MessageView,
): { readonly from: number; readonly to: number } | null {
  if (message.senderId === null) {
    return null
  }
  const previous = messages
    .filter((other) => other.senderId === message.senderId && other.serverSeq < message.serverSeq)
    .at(-1)
  return previous === undefined
    ? null
    : { from: previous.serverReceivedAt, to: message.serverReceivedAt }
}

/**
 * CNV-08 (P0, ADR 0048 décision 5) : la position du pointeur de lecture, le dernier message jugé, sans dépasser le
 * premier message encore en attente ; `null` s'il n'y en a aucun.
 */
export function readUpTo(messages: readonly MessageView[]): number | null {
  let upTo: number | null = null
  for (const message of messages) {
    if (message.status === 'pending') {
      break
    }
    upTo = message.serverSeq
  }
  return upTo
}
