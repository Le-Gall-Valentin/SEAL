import {
  DEFAULT_PRIVACY,
  PRIVACY_QUERY_KEY,
  usePrivacy,
  usePrivacyApi,
} from '@/entities/preferences'
import { useReplaceSettings } from '@/shared/lib'

/** ACC-06, ADR 0056 (décision 3) : chaque choix remplace l'objet entier de la confidentialité. */
export function useUpdatePrivacy() {
  const api = usePrivacyApi()
  const privacy = usePrivacy().data ?? DEFAULT_PRIVACY
  const { change, failure } = useReplaceSettings(PRIVACY_QUERY_KEY, privacy, (next) =>
    api.save(next),
  )
  return { privacy, change, failure }
}
