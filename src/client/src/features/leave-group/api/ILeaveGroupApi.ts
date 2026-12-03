import type { GroupOpBody } from '@/entities/conversation'

/** Port de `POST /api/v1/conversations/{id}/leave` (14.5, GRP-03), avec l'opération LEAVE signée (GRP-10). */
export interface ILeaveGroupApi {
  leave(conversationId: string, op: GroupOpBody): Promise<void>
}
