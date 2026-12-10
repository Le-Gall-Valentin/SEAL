import { useMessages } from '@/shared/i18n'
import type { Conversation } from '../api/IConversationsApi'
import { conversationMessages } from '../i18n'
import { senderFirstName } from './conversations'

/** CNV-04, ACC-07 : le prénom de l'auteur d'un message, « Compte supprimé » pour un compte supprimé (ADR 0055). */
export function useSenderName(): (
  conversation: Conversation,
  userId: string,
) => string | undefined {
  const t = useMessages(conversationMessages)
  const deleted = t('deletedAccount')
  return (conversation, userId) => senderFirstName(conversation, userId, deleted)
}
