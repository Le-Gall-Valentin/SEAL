/**
 * AUTH-35 : fournisseurs OAuth que le client sait afficher, dans l'ordre des boutons de la maquette ; Microsoft
 * (AUTH-34) avec son logo et sa mention « compte UQAC » (ADR 0033).
 */
export const OAUTH_PROVIDER_IDS = ['microsoft', 'google', 'github'] as const

export type OAuthProviderId = (typeof OAUTH_PROVIDER_IDS)[number]

/** Fournisseurs de la section 5.4 du CDC auxquels un compte peut être lié (ADR 0035, point 2). */
export const LINKABLE_OAUTH_PROVIDERS = ['microsoft', 'google', 'github'] as const

/** Port des fournisseurs configurés (ADR 0033). */
export interface IOAuthProvidersApi {
  /** Les fournisseurs configurés, dans l'ordre des boutons ; aucun sans identifiants (OPS-03). */
  providers(signal?: AbortSignal): Promise<readonly OAuthProviderId[]>
}
