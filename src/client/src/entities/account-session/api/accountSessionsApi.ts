import { z } from 'zod'
import { request, requestNoContent } from '@/shared/api'
import type { AccountSession, IAccountSessionsApi } from './IAccountSessionsApi'

/** SEC-01 : réponse bornée et typée ; champs inconnus refusés. */
export const SESSIONS = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: z.uuid(),
        current: z.boolean(),
        createdAt: z.iso.datetime(),
        lastActiveAt: z.iso.datetime(),
        browser: z.string().max(40).nullable(),
        os: z.string().max(40).nullable(),
        ip: z.string().max(64).nullable(),
      }),
    )
    .max(200),
})

function toSessions(dto: z.infer<typeof SESSIONS>): readonly AccountSession[] {
  return dto.items.map((item) => ({
    id: item.id,
    current: item.current,
    createdAt: new Date(item.createdAt),
    lastActiveAt: new Date(item.lastActiveAt),
    browser: item.browser,
    os: item.os,
    ip: item.ip,
  }))
}

/** Adaptateur HTTP du port IAccountSessionsApi. */
export const accountSessionsApi: IAccountSessionsApi = {
  sessions(signal) {
    return request(
      '/api/v1/account/sessions',
      SESSIONS.transform(toSessions),
      signal ? { signal } : {},
    )
  },
  revoke(id) {
    return requestNoContent(`/api/v1/account/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
  revokeOthers() {
    return requestNoContent('/api/v1/account/sessions?scope=others', { method: 'DELETE' })
  },
}
