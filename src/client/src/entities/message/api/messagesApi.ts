import { z } from 'zod'
import { CERTIFICATE, OWN_KEYS } from '@/entities/keyring/@x/message'
import { base64url, isoMillis, lowercaseUuid, PAGE_LIMIT, request } from '@/shared/api'
import { ApiError } from '@/shared/lib'
import type { GroupOpView, HistoryCursor, IMessagesApi, ReceiptView } from './IMessagesApi'

/**
 * CNV-05, ADR 0046 : `{serverSeq, serverReceivedAt, envelope, timestampToken}` ; l'enveloppe et le jeton (NR-03, ADR
 * 0049) restent opaques, lus par 7.7. Un jeton absent n'empêche pas la page : son message sera `integrity_failed`.
 */
export const STORED_ENVELOPE = z.strictObject({
  serverSeq: z.int().min(1),
  serverReceivedAt: z.iso.datetime().transform((text) => Date.parse(text)),
  envelope: z.record(z.string(), z.unknown()),
  timestampToken: z.record(z.string(), z.unknown()).optional(),
})

/** SEC-01 : une page de 50 éléments au plus, comme `limit`. */
export const HISTORY_PAGE = z.strictObject({
  items: z.array(STORED_ENVELOPE).max(PAGE_LIMIT),
  next: z.int().min(1).nullable(),
})

/** 14.3, ADR 0043 point 10 : le certificat signé et sa révocation. */
export const RECORDED_CERTIFICATE = z.strictObject({
  ...CERTIFICATE.shape,
  revokedAt: isoMillis.nullable(),
})

const UUID = lowercaseUuid

/** NR-04, SEC-01 : un accusé servi, strict (PROTOCOL.md 10.2) ; la date passe en millisecondes. */
export const RECEIPT = z.strictObject({
  kind: z.union([z.literal(1), z.literal(2)]),
  messageId: UUID,
  conversationId: UUID,
  recipientId: UUID,
  recipientCertSerial: base64url(16),
  payloadHash: base64url(32),
  at: isoMillis,
  signature: base64url(64),
})

/** NR-05, SEC-01 : accusés de `receipt.new`, lus strictement un par un ; un accusé hors schéma est écarté. */
export function parseRelayedReceipts(relayed: readonly unknown[]): ReceiptView[] {
  return relayed.flatMap((raw) => {
    const parsed = RECEIPT.safeParse(raw)
    return parsed.success ? [parsed.data] : []
  })
}

/** GRP-12, SEC-01 : une opération du journal de groupe, stricte (ADR 0051, décision 5) ; la date passe en millisecondes. */
export const GROUP_OP = z.strictObject({
  conversationId: UUID,
  seq: z.int().min(1),
  actorId: UUID,
  type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  prevHash: base64url(32),
  actorCertSerial: base64url(16),
  targets: z.array(UUID).max(50),
  name: z.string().max(128),
  at: isoMillis,
  signature: base64url(64),
})

export const GROUP_OPS = z.strictObject({
  items: z.array(GROUP_OP).max(50),
  next: z.int().min(1).nullable(),
})

/** GRP-10, SEC-01 : l'opération de `group.op`, lue strictement ; hors schéma, `null`. */
export function parseRelayedGroupOp(relayed: unknown): GroupOpView | null {
  const parsed = GROUP_OP.safeParse(relayed)
  return parsed.success ? parsed.data : null
}

/** NR-05 : au plus un accusé par destinataire et par type ; un groupe compte 50 membres au plus. */
export const RECEIPTS = z.strictObject({ items: z.array(RECEIPT).max(100) })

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
  receipts: async (messageId, signal) =>
    (
      await request(
        `/api/v1/messages/${encodeURIComponent(messageId)}/receipts`,
        RECEIPTS,
        signal === undefined ? {} : { signal },
      )
    ).items,
  groupOps: (conversationId, after, signal) =>
    request(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/ops?after=${String(after)}&limit=${String(PAGE_LIMIT)}`,
      GROUP_OPS,
      signal === undefined ? {} : { signal },
    ),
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
