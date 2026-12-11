import { createContext, use } from 'react'
import type { Privacy } from '../api/IPrivacyApi'

/** ADR 0056 (décision 3) : défauts du serveur. */
export const DEFAULT_PRIVACY: Privacy = {
  invitationPolicy: 'EVERYONE',
  readReceipts: true,
  typingIndicators: true,
}

const CurrentPrivacy = createContext<Privacy | null>(DEFAULT_PRIVACY)

/** ACC-06 : confidentialité appliquée, fournie par app ; `null` tant qu'elle n'est pas lue. */
export const CurrentPrivacyProvider = CurrentPrivacy

/** ACC-06 : confidentialité appliquée ; `null` tant qu'elle n'est pas lue (échec fermé pour les READ). */
export function useCurrentPrivacy(): Privacy | null {
  return use(CurrentPrivacy)
}
