/** Compte courant de GET /api/v1/auth/me (CDC, section 14.1), en types du client. */
export interface Account {
  readonly id: string
  readonly username: string
  readonly displayName: string
  readonly email: string
  readonly status: 'PENDING_EMAIL' | 'ACTIVE'
  /** AUTH-14 : renseignée pour un compte en attente ; codeExpiresAt est nul quand aucun code n'est vivant. */
  readonly verification: {
    readonly codeExpiresAt: Date | null
    readonly resendsRemaining: number
  } | null
  /** AUTH-40, ADR 0055 : le compte a un TOTP actif ; la carte Double authentification en dépend. */
  readonly totpEnabled: boolean
  /** AUTH-43, ADR 0055 (décision 14) : codes de secours inutilisés, de 0 à 10 ; 0 sans TOTP actif. */
  readonly recoveryCodesLeft: number
}

/** Port de la tranche session (ADR 0024, point 7) : les hooks ne connaissent que lui. */
export interface ISessionApi {
  /**
   * Compte de la session, ou null pour un anonyme. AUTH-24, ADR 0055 : une session qui attend le TOTP rejette par une
   * ApiError MFA_REQUIRED (403), que les gardes de route reconnaissent.
   */
  me(signal?: AbortSignal): Promise<Account | null>
  /** AUTH-60 : jeton CSRF rechargé au démarrage. */
  reloadCsrf(): Promise<void>
}
