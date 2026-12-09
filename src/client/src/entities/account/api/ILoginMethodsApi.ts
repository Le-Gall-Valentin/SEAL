import type { OAuthProviderId } from '@/entities/oauth-provider/@x/account'

/**
 * Méthodes de connexion du compte (ADR 0035, point 2) : un mot de passe ou non, et les fournisseurs liés, dans l'ordre
 * des boutons. La ré-authentification n'offre que celles-ci (AUTH-55).
 */
export interface LoginMethods {
  readonly passwordSet: boolean
  readonly providers: readonly OAuthProviderId[]
  /** ACC-04, ADR 0055 : chaque fournisseur lié, avec le dernier courriel vu chez lui et la date de liaison. */
  readonly identities: readonly LinkedIdentity[]
}

/** ACC-04 : « Lié · courriel » de la carte Comptes liés. */
export interface LinkedIdentity {
  readonly provider: OAuthProviderId
  readonly email: string | null
  readonly linkedAt: Date
}

/** Port de GET /api/v1/account/identities. */
export interface ILoginMethodsApi {
  loginMethods(signal?: AbortSignal): Promise<LoginMethods>
}
