import type { OAuthProviderId } from '@/entities/oauth-provider'

/** Port de la tranche link-identity (ACC-04, ADR 0055). */
export interface ILinkIdentityApi {
  /** En mode sudo : marque la session pour une liaison avec ce fournisseur. */
  startLink(provider: OAuthProviderId): Promise<void>
  /** Navigation de premier niveau vers le départ OAuth (ADR 0032, point 3). */
  navigate(path: string): void
  /** En mode sudo : délie le fournisseur ; refusé pour la dernière méthode de connexion. */
  unlink(provider: OAuthProviderId): Promise<void>
}
