import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LOGIN_METHODS_QUERY_KEY } from '@/entities/account'
import type { OAuthProviderId } from '@/entities/oauth-provider'
import { useSubmitGuard } from '@/shared/lib'
import { linkFailureOf } from './linkFailure'
import { useLinkIdentityApi } from './linkIdentityApiPort'

/**
 * ACC-04, ADR 0055 : « Lier » marque la session, puis navigue vers le départ OAuth, qui revient sur /parametres ;
 * « Délier » retire la liaison. Un refus faute de mode sudo ouvre la ré-authentification et rejoue le geste ; la liste
 * des méthodes est relue après chaque retrait, réussi ou non.
 */
export function useLinkIdentity(onReauthRequired: (retry: () => void) => void) {
  const api = useLinkIdentityApi()
  const client = useQueryClient()
  const guard = useSubmitGuard()
  const link = useMutation({
    mutationFn: async (provider: OAuthProviderId) => {
      await api.startLink(provider)
      return provider
    },
    onSuccess: (provider) => {
      api.navigate(`/oauth2/authorization/${provider}`)
    },
    onError: (error, provider) => {
      const kind = linkFailureOf(error).kind
      if (kind === 'reauth-required') {
        onReauthRequired(() => {
          link.mutate(provider)
        })
      } else if (kind === 'linked-here') {
        // ADR 0055 (décision 13) : lié entre-temps depuis un autre onglet ; la liste le montre.
        void client.invalidateQueries({ queryKey: LOGIN_METHODS_QUERY_KEY })
      }
    },
  })
  const unlink = useMutation({
    mutationFn: (provider: OAuthProviderId) => api.unlink(provider),
    onSettled: () => client.invalidateQueries({ queryKey: LOGIN_METHODS_QUERY_KEY }),
    onError: (error, provider) => {
      if (linkFailureOf(error).kind === 'reauth-required') {
        onReauthRequired(() => {
          unlink.mutate(provider)
        })
      }
    },
  })
  const error = link.error ?? unlink.error
  const failure = error === null ? null : linkFailureOf(error)
  return {
    pending: link.isPending || unlink.isPending,
    failure:
      failure === null ||
      failure.kind === 'reauth-required' ||
      failure.kind === 'gone' ||
      failure.kind === 'linked-here'
        ? null
        : failure,
    link: (provider: OAuthProviderId) => {
      unlink.reset()
      guard.run(() => link.mutateAsync(provider))
    },
    unlink: (provider: OAuthProviderId) => {
      link.reset()
      guard.run(() => unlink.mutateAsync(provider))
    },
  }
}
