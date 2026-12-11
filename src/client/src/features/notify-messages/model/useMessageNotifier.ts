import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { cachedConversation } from '@/entities/conversation'
import { type StoredEnvelope, useOpenPreview } from '@/entities/message'
import { useCurrentPreferences } from '@/entities/preferences'
import { useMessages } from '@/shared/i18n'
import { playChime } from '@/shared/lib'
import { notifyMessages } from '../i18n'
import { type NotifierDeps, notifyIncoming } from './notifyIncoming'

const browser: Pick<NotifierDeps, 'visible' | 'permission' | 'show' | 'chime'> = {
  visible: () => document.visibilityState === 'visible',
  permission: () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission),
  show: (title, options) => {
    new Notification(title, options)
  },
  chime: playChime,
}

/**
 * ACC-05, ADR 0056 : notifie un message d'un autre, SEAL en arrière-plan, selon les préférences. L'aperçu ouvre
 * l'enveloppe de la trame reçue, aux règles de la liste ; seul un message vérifié donne son texte, et jamais SEAL
 * verrouillé (`isLocked`, relu après l'ouverture).
 */
export function useMessageNotifier(
  userId: string,
  isLocked: () => boolean,
): (conversationId: string, envelope: StoredEnvelope) => void {
  const client = useQueryClient()
  const { notifications } = useCurrentPreferences()
  const openPreview = useOpenPreview(userId)
  const t = useMessages(notifyMessages)
  return useCallback(
    (conversationId: string, envelope: StoredEnvelope) => {
      const previewText = async (id: string) => {
        const conversation = cachedConversation(client, id)
        const view =
          conversation === undefined
            ? null
            : await openPreview({ ...conversation, lastEnvelope: envelope })
        return view?.status === 'verified' ? view.body : null
      }
      void notifyIncoming(
        { ...browser, previewText, newMessage: t('newMessage'), isLocked },
        notifications,
        conversationId,
      ).catch(() => undefined)
    },
    [client, notifications, openPreview, t, isLocked],
  )
}
