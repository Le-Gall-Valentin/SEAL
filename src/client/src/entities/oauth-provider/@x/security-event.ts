// API croisée de oauth-provider pour l'entité security-event (ADR 0012) : les fournisseurs qu'un événement du journal
// peut nommer, et leur nom affiché (ACC-08, ADR 0058).
export { OAUTH_PROVIDER_IDS } from '../api/IOAuthProvidersApi'
export type { OAuthProviderId } from '../api/IOAuthProvidersApi'
export { useOAuthProviderName } from '../model/useOAuthProviderName'
