// API publique de l'entité account-session (ADR 0012).
export type { AccountSession, IAccountSessionsApi } from './api/IAccountSessionsApi'
export { accountSessionsApi } from './api/accountSessionsApi'
export { AccountSessionsApiProvider, useAccountSessionsApi } from './model/accountSessionsPort'
export { deviceKind, lastActivityOf, sessionLabel } from './model/lastActivity'
export type { LastActivity } from './model/lastActivity'
export { ACCOUNT_SESSIONS_QUERY_KEY, useAccountSessions } from './model/useAccountSessions'
