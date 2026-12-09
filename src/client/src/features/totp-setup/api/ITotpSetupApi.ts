/** Secret en attente rendu par setup (AUTH-40) : base32, et l'URI otpauth:// que le code QR porte. */
export interface TotpEnrollment {
  readonly secret: string
  readonly uri: string
}

/** Port de la tranche totp-setup (AUTH-40 à AUTH-44, ADR 0055). */
export interface ITotpSetupApi {
  /** En mode sudo : un secret neuf remplace le secret en attente. */
  setup(): Promise<TotpEnrollment>
  /** Le code de l'application active le TOTP ; rend les 10 codes de secours, montrés une seule fois. */
  enable(code: string): Promise<readonly string[]>
  /** En mode sudo : un code TOTP ou de secours désactive le TOTP. */
  disable(code: string): Promise<void>
  /** En mode sudo : 10 nouveaux codes de secours ; les anciens ne valent plus. */
  regenerateRecoveryCodes(): Promise<readonly string[]>
}
