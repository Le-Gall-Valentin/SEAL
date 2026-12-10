import type { LinkedIdentity } from '@/entities/account'
import { OAUTH_PROVIDER_IDS, type OAuthProviderId } from '@/entities/oauth-provider'

/**
 * ACC-04 : les fournisseurs proposés sont ceux que le serveur a configurés, plus ceux déjà liés, qu'on peut toujours
 * délier ; dans l'ordre de la maquette.
 */
export function linkedAccountRows(
  configured: readonly OAuthProviderId[],
  identities: readonly LinkedIdentity[],
): readonly { readonly provider: OAuthProviderId; readonly identity: LinkedIdentity | null }[] {
  return OAUTH_PROVIDER_IDS.flatMap((provider) => {
    const identity = identities.find((linked) => linked.provider === provider) ?? null
    return identity !== null || configured.includes(provider) ? [{ provider, identity }] : []
  })
}
