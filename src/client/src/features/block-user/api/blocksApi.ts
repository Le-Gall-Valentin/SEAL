import { z } from 'zod'
import { isUsernameWellFormed } from '@/entities/account'
import { request, requestNoContent } from '@/shared/api'
import type { BlockedUser, IBlocksApi } from './IBlocksApi'

const PATH = '/api/v1/account/blocks'

/** SEC-01 : liste fermée, identifiants bien formés (échec fermé). */
export const BLOCKED = z.array(
  z.strictObject({
    userId: z.uuid(),
    username: z.string().max(20).refine(isUsernameWellFormed),
    blockedAt: z.iso.datetime(),
  }),
)

/** Adaptateur HTTP du port IBlocksApi. */
export const blocksApi: IBlocksApi = {
  block: (userId) => requestNoContent(PATH, { method: 'POST', body: { userId } }),
  unblock: (userId) =>
    requestNoContent(`${PATH}/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  async blocked(signal) {
    const items = await request(PATH, BLOCKED, signal ? { signal } : {})
    return items.map((item): BlockedUser => ({ ...item, blockedAt: new Date(item.blockedAt) }))
  },
}
