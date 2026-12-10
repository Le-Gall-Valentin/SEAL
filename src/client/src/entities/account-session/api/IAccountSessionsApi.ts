/** Une session du compte, telle que GET /account/sessions la rend (AUTH-54, ADR 0055). */
export interface AccountSession {
  /** Lignée de la session, jamais l'identifiant de son cookie. */
  readonly id: string
  readonly current: boolean
  readonly createdAt: Date
  readonly lastActiveAt: Date
  readonly browser: string | null
  readonly os: string | null
  /** IP tronquée (a.b.c.x, ou /48 suivi de ::x). */
  readonly ip: string | null
}

/** Port de la tranche account-session. */
export interface IAccountSessionsApi {
  sessions(signal?: AbortSignal): Promise<readonly AccountSession[]>
  /** 404 si la lignée n'est plus active ; 403 pour la session courante. */
  revoke(id: string): Promise<void>
  revokeOthers(): Promise<void>
}
