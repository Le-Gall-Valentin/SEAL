import { z } from 'zod'
import { CERTIFICATE, isoMillis, OWN_KEYS } from '@/entities/keyring/@x/message'
import { PAGE_LIMIT, request } from '@/shared/api'
import { ApiError } from '@/shared/lib'
import type { HistoryCursor, IMessagesApi } from './IMessagesApi'

/**
 * CNV-05, ADR 0046 : `{serverSeq, serverReceivedAt, envelope, timestampToken}` ; l'enveloppe et le jeton (NR-03, ADR
 * 0049) restent opaques, lus par 7.7. Un jeton absent n'empêche pas la page : son message sera `integrity_failed`.
 */
const STORED_ENVELOPE = z.strictObject({
  serverSeq: z.int().min(1),
  serverReceivedAt: z.iso.datetime().transform((text) => Date.parse(text)),
  envelope: z.record(z.string(), z.unknown()),
  timestampToken: z.record(z.string(), z.unknown()).optional(),
})

/** SEC-01 : une page de 50 éléments au plus, comme `limit`. */
const HISTORY_PAGE = z.strictObject({
  items: z.array(STORED_ENVELOPE).max(PAGE_LIMIT),
  next: z.int().min(1).nullable(),
})

/** 14.3, ADR 0043 point 10 : le certificat signé et sa révocation. */
const RECORDED_CERTIFICATE = z.strictObject({
  ...CERTIFICATE.shape,
  revokedAt: isoMillis.nullable(),
})

/** Rend `undefined` pour 404 KEY_NOT_FOUND ; toute autre erreur remonte telle quelle. */
async function unlessNotFound<T>(pending: Promise<T>): Promise<T | undefined> {
  try {
    return await pending
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'KEY_NOT_FOUND') {
      return undefined
    }
    throw error
  }
}

function historyPath(conversationId: string, cursor: HistoryCursor): string {
  const query = new URLSearchParams()
  if (cursor.before !== undefined) {
    query.set('before', String(cursor.before))
  }
  if (cursor.after !== undefined) {
    query.set('after', String(cursor.after))
  }
  if (cursor.limit !== undefined) {
    query.set('limit', String(cursor.limit))
  }
  const search = query.toString()
  return `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages${search === '' ? '' : `?${search}`}`
}

export const messagesApi: IMessagesApi = {
  history: (conversationId, cursor, signal) =>
    request(
      historyPath(conversationId, cursor),
      HISTORY_PAGE,
      signal === undefined ? {} : { signal },
    ),
  certificate: (serial, signal) =>
    unlessNotFound(
      request(
        `/api/v1/keys/certificates/${encodeURIComponent(serial)}`,
        RECORDED_CERTIFICATE,
        signal === undefined ? {} : { signal },
      ),
    ),
  userKeys: (userId, signal) =>
    unlessNotFound(
      request(
        `/api/v1/users/${encodeURIComponent(userId)}/keys`,
        OWN_KEYS,
        signal === undefined ? {} : { signal },
      ),
    ),
}
