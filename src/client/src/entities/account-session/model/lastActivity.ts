/** AUTH-54, Parametres-Tablette : « Active maintenant », ou « Dernière activité il y a N min ». */
export type LastActivity =
  { readonly kind: 'now' } | { readonly kind: 'minutes'; readonly minutes: number }

const MINUTE_MS = 60_000

/** Une session expire après 30 minutes d'inactivité (AUTH-52) : les minutes suffisent. */
export function lastActivityOf(lastActiveAt: Date, now: number): LastActivity {
  const minutes = Math.floor((now - lastActiveAt.getTime()) / MINUTE_MS)
  return minutes < 1 ? { kind: 'now' } : { kind: 'minutes', minutes }
}

/** « Firefox · Windows » ; null quand ni le navigateur ni le système ne sont reconnus (ADR 0055). */
export function sessionLabel(browser: string | null, os: string | null): string | null {
  const parts = [browser, os].filter((part): part is string => part !== null)
  return parts.length === 0 ? null : parts.join(' · ')
}

/** Pictogramme de la session : téléphone ou ordinateur. */
export function deviceKind(os: string | null): 'phone' | 'desktop' {
  return os === 'iOS' || os === 'Android' ? 'phone' : 'desktop'
}
