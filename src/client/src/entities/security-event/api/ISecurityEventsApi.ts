/** ACC-08, ADR 0058 (décision 2) : les types que le serveur montre, par liste blanche. */
export const SECURITY_EVENT_TYPES = [
  'ACCOUNT_REGISTERED',
  'LOGIN_SUCCEEDED',
  'LOGIN_FAILED',
  'LOGOUT',
  'SESSION_REVOKED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'EMAIL_CHANGED',
  'TOTP_ENABLED',
  'TOTP_DISABLED',
  'RECOVERY_CODES_REGENERATED',
  'OAUTH_LINKED',
  'OAUTH_UNLINKED',
  'IDENTITY_KEY_PUBLISHED',
  'IDENTITY_KEY_RESET',
  'RECOVERY_KEY_REGENERATED',
  'RATE_LIMIT_EXCEEDED',
] as const

export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number]

/** Un événement du journal de sécurité, tel que GET /account/security-events le rend (ACC-08, ADR 0058). */
export interface SecurityEvent {
  readonly id: string
  readonly type: SecurityEventType
  readonly occurredAt: Date
  /** Adresse tronquée (a.b.c.x, ou /48 suivi de ::x). */
  readonly ipPrefix: string | null
  readonly browser: string | null
  readonly os: string | null
  /** Fournisseur, méthode de connexion ou nombre de sessions, selon le type (ADR 0058, décision 3). */
  readonly detail: string | null
}

/** Une page du journal ; `next` est le curseur `before` de la suivante, `null` à la fin. */
export interface SecurityEventsPage {
  readonly items: readonly SecurityEvent[]
  readonly next: string | null
}

/** Port de la tranche security-event. */
export interface ISecurityEventsApi {
  page(before: string | null, signal?: AbortSignal): Promise<SecurityEventsPage>
}
