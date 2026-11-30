import { requestNoContent } from '@/shared/api'
import type { IReadPointerApi } from './IReadPointerApi'

/** Adaptateur HTTP du port IReadPointerApi (CNV-08). */
export const readPointerApi: IReadPointerApi = {
  markRead: (conversationId, upToServerSeq) =>
    requestNoContent(`/api/v1/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: 'POST',
      body: { upToServerSeq },
    }),
}
