import { useOAuthProviderName } from '@/entities/oauth-provider/@x/security-event'
import { useMessages } from '@/shared/i18n'
import { securityEventMessages } from '../i18n'
import type { SecurityEventDescription } from './describeSecurityEvent'

/** ACC-08 : le libellé d'un événement décrit, dans la langue courante, le fournisseur nommé (« Compte GitHub lié »). */
export function useSecurityEventLabel(): (description: SecurityEventDescription) => string {
  const t = useMessages(securityEventMessages)
  const providerName = useOAuthProviderName()
  return (description) =>
    t(description.message, {
      provider: description.provider === null ? '' : providerName(description.provider),
      count: description.count ?? 0,
    })
}
