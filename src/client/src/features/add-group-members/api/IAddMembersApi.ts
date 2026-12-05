import type { Conversation, GroupOpBody } from '@/entities/conversation'

/** Port de `POST /api/v1/conversations/{id}/members` (14.5, GRP-03), avec l'opération ADD signée (GRP-10). */
export interface IAddMembersApi {
  admit(conversationId: string, userIds: readonly string[], op: GroupOpBody): Promise<Conversation>
}
