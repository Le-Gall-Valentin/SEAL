/** Port de la tranche totp-login (AUTH-24) : le second facteur de la connexion. */
export interface ITotpLoginApi {
  /** POST /auth/login/totp : un code TOTP à 6 chiffres, ou un code de secours XXXX-XXXX-XXXX-XXXX. */
  verify(code: string): Promise<void>
}
