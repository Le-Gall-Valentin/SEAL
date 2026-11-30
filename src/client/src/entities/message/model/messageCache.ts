import type { QueryClient } from '@tanstack/react-query'
import type { IMessagesApi, StoredEnvelope } from '../api/IMessagesApi'

/** KEY-41 : le cache ne garde que des enveloppes, chiffrées ; `older` est le curseur de la page plus ancienne. */
export interface MessagesCache {
  readonly items: readonly StoredEnvelope[]
  readonly older: number | null
}

export const MESSAGES_ROOT_KEY = ['messages'] as const

export function messagesKey(conversationId: string) {
  return [...MESSAGES_ROOT_KEY, conversationId] as const
}

/** CNV-05 : un élément par `serverSeq`, trié ; le premier reçu reste. */
export function mergeEnvelopes(
  items: readonly StoredEnvelope[],
  added: readonly StoredEnvelope[],
): StoredEnvelope[] {
  const bySeq = new Map<number, StoredEnvelope>()
  for (const item of [...items, ...added]) {
    if (!bySeq.has(item.serverSeq)) {
      bySeq.set(item.serverSeq, item)
    }
  }
  return [...bySeq.values()].sort((left, right) => left.serverSeq - right.serverSeq)
}

/**
 * MSG-27 : range le message relayé dans le cache de sa conversation, si elle est chargée ; sinon son historique le
 * lira. Aucune requête : une réception ne prolonge pas la session (AUTH-52, ADR 0046 décision 1).
 */
export function receiveRealtime(
  client: QueryClient,
  message: StoredEnvelope & { readonly conversationId: string },
): void {
  const { conversationId, ...item } = message
  client.setQueryData<MessagesCache>(messagesKey(conversationId), (cache) =>
    cache === undefined ? cache : { ...cache, items: mergeEnvelopes(cache.items, [item]) },
  )
}

/** TRN-15 : rattrape ce qu'une coupure a manqué, par `after` depuis le dernier `serverSeq` en cache. */
export async function catchUp(
  client: QueryClient,
  api: Pick<IMessagesApi, 'history'>,
  conversationId: string,
): Promise<void> {
  let after = client
    .getQueryData<MessagesCache>(messagesKey(conversationId))
    ?.items.at(-1)?.serverSeq
  while (after !== undefined) {
    const page = await api.history(conversationId, { after })
    client.setQueryData<MessagesCache>(messagesKey(conversationId), (cache) =>
      cache === undefined ? cache : { ...cache, items: mergeEnvelopes(cache.items, page.items) },
    )
    after = page.next ?? undefined
  }
}

export function certificateKey(serial: string) {
  return ['certificates', serial] as const
}

export function userKeysKey(userId: string) {
  return ['userKeys', userId] as const
}

/**
 * KEY-34 : un certificat émis pour `userId` (`key.changed`) rend périmés ses clés et les certificats lus ; ils seront
 * relus au prochain usage, sans requête ici (AUTH-52).
 */
export async function markKeysStale(client: QueryClient, userId: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: ['certificates'], refetchType: 'none' }),
    client.invalidateQueries({ queryKey: userKeysKey(userId), refetchType: 'none' }),
  ])
}

/** TRN-15 : rattrape chaque conversation dont les messages sont en cache. */
export async function catchUpAll(
  client: QueryClient,
  api: Pick<IMessagesApi, 'history'>,
): Promise<void> {
  const loaded = client
    .getQueryCache()
    .findAll({ queryKey: MESSAGES_ROOT_KEY })
    .map((query) => query.queryKey[1])
    .filter((id): id is string => typeof id === 'string')
  await Promise.all(loaded.map((id) => catchUp(client, api, id)))
}
