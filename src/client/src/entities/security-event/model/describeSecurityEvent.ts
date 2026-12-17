import {
  OAUTH_PROVIDER_IDS,
  type OAuthProviderId,
} from '@/entities/oauth-provider/@x/security-event'
import type { SecurityEvent } from '../api/ISecurityEventsApi'
import type { securityEventMessages } from '../i18n'

/** Pictogrammes de la carte (Parametres-Tablette) : entrée, refus, cadenas, bouclier, clé. */
export type SecurityEventIcon = 'entry' | 'refusal' | 'lock' | 'shield' | 'key'

export type SecurityEventMessage = keyof (typeof securityEventMessages)['fr']

/** Ce que la carte affiche d'un événement : le libellé, ses paramètres, son pictogramme et sa couleur. */
export interface SecurityEventDescription {
  readonly message: SecurityEventMessage
  readonly provider: OAuthProviderId | null
  readonly count: number | null
  readonly icon: SecurityEventIcon
  readonly danger: boolean
}

function providerOf(detail: string | null): OAuthProviderId | null {
  return OAUTH_PROVIDER_IDS.find((id) => id === detail) ?? null
}

function plain(message: SecurityEventMessage, icon: SecurityEventIcon): SecurityEventDescription {
  return { message, provider: null, count: null, icon, danger: false }
}

function withProvider(
  provider: OAuthProviderId | null,
  known: SecurityEventMessage,
  unknown: SecurityEventMessage,
  icon: SecurityEventIcon,
  danger = false,
): SecurityEventDescription {
  return provider === null
    ? { message: unknown, provider: null, count: null, icon, danger }
    : { message: known, provider, count: null, icon, danger }
}

function loginFailed(detail: string | null): SecurityEventDescription {
  const refusal = (message: SecurityEventMessage): SecurityEventDescription => ({
    message,
    provider: null,
    count: null,
    icon: 'refusal',
    danger: true,
  })
  if (detail === 'password') {
    return refusal('loginRefusedPassword')
  }
  if (detail === 'totp') {
    return refusal('loginRefusedCode')
  }
  return withProvider(providerOf(detail), 'loginRefusedWith', 'loginRefused', 'refusal', true)
}

function sessionsRevoked(detail: string | null): SecurityEventDescription {
  const count = detail !== null && /^\d{1,4}$/.test(detail) ? Number(detail) : 1
  return count === 1
    ? plain('sessionRevoked', 'entry')
    : { message: 'sessionsRevoked', provider: null, count, icon: 'entry', danger: false }
}

/** ACC-08, ADR 0058 : libellé et pictogramme d'un événement, validés par Valentin le 17 décembre 2026. */
export function describeSecurityEvent(event: SecurityEvent): SecurityEventDescription {
  switch (event.type) {
    case 'ACCOUNT_REGISTERED':
      return plain('registered', 'entry')
    case 'LOGIN_SUCCEEDED':
      return withProvider(providerOf(event.detail), 'loginWith', 'login', 'entry')
    case 'LOGIN_FAILED':
      return loginFailed(event.detail)
    case 'LOGOUT':
      return plain('logout', 'entry')
    case 'SESSION_REVOKED':
      return sessionsRevoked(event.detail)
    case 'PASSWORD_CHANGED':
      return plain('passwordChanged', 'lock')
    case 'PASSWORD_RESET':
      return plain('passwordReset', 'lock')
    case 'EMAIL_CHANGED':
      return plain('emailChanged', 'lock')
    case 'TOTP_ENABLED':
      return plain('totpEnabled', 'shield')
    case 'TOTP_DISABLED':
      return plain('totpDisabled', 'shield')
    case 'RECOVERY_CODES_REGENERATED':
      return plain('recoveryCodesRegenerated', 'shield')
    case 'OAUTH_LINKED':
      return withProvider(providerOf(event.detail), 'oauthLinked', 'oauthLinkedUnknown', 'lock')
    case 'OAUTH_UNLINKED':
      return withProvider(providerOf(event.detail), 'oauthUnlinked', 'oauthUnlinkedUnknown', 'lock')
    case 'IDENTITY_KEY_PUBLISHED':
      return plain('identityKeyPublished', 'key')
    case 'IDENTITY_KEY_RESET':
      return plain('identityKeyReset', 'key')
    case 'RECOVERY_KEY_REGENERATED':
      return plain('recoveryKeyRegenerated', 'key')
    case 'RATE_LIMIT_EXCEEDED':
      return { ...plain('rateLimited', 'refusal'), danger: true }
    default: {
      const unreachable: never = event.type
      return unreachable
    }
  }
}
