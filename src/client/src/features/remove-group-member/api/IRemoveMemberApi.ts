import type { GroupOpBody } from '@/entities/conversation'

/** Port de `DELETE /api/v1/conversations/{id}/members/{userId}` (14.5, GRP-03), avec l'opération REMOVE signée (GRP-10). */
export interface IRemoveMemberApi {
  exclude(conversationId: string, userId: string, op: GroupOpBody): Promise<void>
}
