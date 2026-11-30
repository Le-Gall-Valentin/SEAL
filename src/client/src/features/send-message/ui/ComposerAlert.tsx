import { useMessages } from '@/shared/i18n'
import { isolate } from '@/shared/lib'
import { sendMessageMessages } from '../i18n'
import type { SendResult } from '../model/sendMessage'

/** SEC-10 : un 429 sans Retry-After lisible vaut une minute, comme ailleurs. */
export const DEFAULT_RETRY_SECONDS = 60

/** Ce qui empêche un envoi : un refus de l'envoi, ou un texte trop long (7.3). */
export type Failure = Exclude<SendResult, { readonly ok: true }> | { readonly reason: 'too_long' }

/** ADR 0048 (décisions 2 et 16) : le refus d'un envoi, sous le champ, annoncé. */
export function ComposerAlert({
  failure,
  firstNameOf,
}: {
  readonly failure: Failure
  readonly firstNameOf: (userId: string) => string | undefined
}) {
  const t = useMessages(sendMessageMessages)
  const text = (() => {
    switch (failure.reason) {
      case 'too_long':
        return t('tooLong')
      case 'key_unavailable':
        return t('keyUnavailable')
      case 'key_change_unaccepted':
        return t('keyChangeUnaccepted', { name: isolate(firstNameOf(failure.userId) ?? '') })
      case 'not_friends':
        return t('notFriends')
      case 'rate_limited':
        return t('rateLimited', {
          seconds: String(failure.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS),
        })
      case 'network':
        return t('network')
      case 'refused':
      case 'identity_replaced':
        return t('refused')
    }
  })()
  return (
    <p role="alert" className="m-0 mt-2 px-2 text-[12.5px] leading-[1.4] text-danger">
      {text}
    </p>
  )
}
