import type { ConversationMembers } from '../api/IDeleteAccountApi'

/**
 * ACC-07, GRP-06 : avant la suppression, le compte quitte les groupes dont il est encore membre ; ni les directes, ni
 * les groupes déjà quittés. L'identifiant se compare sans la casse.
 */
export function activeGroupIds(
  conversations: readonly ConversationMembers[],
  me: string,
): readonly string[] {
  const wanted = me.toLowerCase()
  return conversations
    .filter(
      (conversation) =>
        conversation.type === 'GROUP' &&
        conversation.members.some((member) => member.userId.toLowerCase() === wanted),
    )
    .map((conversation) => conversation.id)
}

export type { ConversationMembers }
