/** Port de POST /api/v1/auth/reauth (AUTH-55, ADR 0034). */
export interface IReauthApi {
  /** Ouvre le mode sudo par le mot de passe ; la session reçoit un nouvel identifiant et un nouveau jeton CSRF. */
  reauthenticate(password: string): Promise<void>
  /** AUTH-55, ADR 0055 (décision 14) : ouvre le mode sudo par le code de l'application d'authentification. */
  reauthenticateWithCode(code: string): Promise<void>
}
