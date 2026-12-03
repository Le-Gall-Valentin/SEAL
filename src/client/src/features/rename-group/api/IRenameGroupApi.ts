import type { Conversation, GroupOpBody } from '@/entities/conversation'

/** Port de `PATCH /api/v1/conversations/{id}` (14.5, GRP-03), avec l'opération RENAME signée (GRP-10). */
export interface IRenameGroupApi {
  rename(conversationId: string, name: string, op: GroupOpBody): Promise<Conversation>
}
