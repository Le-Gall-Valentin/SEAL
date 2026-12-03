import type { Conversation, GroupOpBody } from '@/entities/conversation'

/** Port de `POST /api/v1/conversations/group` (14.5, CNV-03), avec l'identifiant et l'opération CREATE signée (GRP-10). */
export interface ICreateGroupApi {
  createGroup(
    conversationId: string,
    name: string,
    memberIds: readonly string[],
    op: GroupOpBody,
  ): Promise<Conversation>
}
