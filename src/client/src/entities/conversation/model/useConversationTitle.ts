import { useMessages } from '@/shared/i18n'
import type { Conversation } from '../api/IConversationsApi'
import { conversationMessages } from '../i18n'
import { titleOf } from './conversations'

/** CNV-04, ACC-07 : le titre d'une conversation, « Compte supprimé » pour la directe d'un compte supprimé. */
export function useConversationTitle(): (
  conversation: Conversation,
  me: string,
) => string | undefined {
  const t = useMessages(conversationMessages)
  const deleted = t('deletedAccount')
  return (conversation, me) => titleOf(conversation, me, deleted)
}
