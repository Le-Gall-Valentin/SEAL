// API publique du segment shared/i18n (ADR 0017) : le mécanisme de traduction, sans aucun texte métier ; chaque
// tranche déclare ses textes dans son segment i18n. translate reste interne (Q4).
export { LanguageProvider, useDateStyle, useMessages } from './LanguageProvider'
export { useDateFormat } from './useDateFormat'
export { defineMessages, hasMessage, type Language } from './messages'
export { DEFAULT_DATE_STYLE, twelveHourClock, type DateStyle, type TimeFormat } from './dateStyle'
