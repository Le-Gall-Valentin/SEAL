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
  const key = messagesKey(conversationId)
  if (client.getQueryData<MessagesCache>(key) === undefined) {
    // TRN-15 : la première page est en cours de lecture ; le message attend d'y être fusionné (borné).
    if (client.getQueryState(key)?.fetchStatus === 'fetching') {
      const waiting = buffersOf(client)
      waiting.set(
        conversationId,
        [...(waiting.get(conversationId) ?? []), item].slice(-BUFFERED_MAX),
      )
    }
    return
  }
  client.setQueryData<MessagesCache>(key, (cache) =>
    cache === undefined ? cache : { ...cache, items: mergeEnvelopes(cache.items, [item]) },
  )
}

/** TRN-15 : au plus une page de messages relayés pendant la première lecture. */
const BUFFERED_MAX = 50

const BUFFERS = new WeakMap<QueryClient, Map<string, StoredEnvelope[]>>()

function buffersOf(client: QueryClient): Map<string, StoredEnvelope[]> {
  let buffers = BUFFERS.get(client)
  if (buffers === undefined) {
    buffers = new Map()
    BUFFERS.set(client, buffers)
  }
  return buffers
}

/** TRN-15 : les messages relayés pendant la première lecture de cette conversation, une seule fois. */
export function takeBuffered(client: QueryClient, conversationId: string): StoredEnvelope[] {
  const buffers = buffersOf(client)
  const taken = buffers.get(conversationId) ?? []
  buffers.delete(conversationId)
  return taken
}

/** TRN-15 : le dernier `serverSeq` contigu depuis le début du cache ; un saut marque ce que la coupure a manqué. */
function contiguousEnd(items: readonly StoredEnvelope[]): number | undefined {
  let end = items[0]?.serverSeq
  for (const item of items.slice(1)) {
    if (end === undefined || item.serverSeq !== end + 1) {
      break
    }
    end = item.serverSeq
  }
  return end
}

/** A10 : une coupure ne demande pas plus de pages qu'une conversation n'en tient. */
const CATCH_UP_MAX_PAGES = 100

/**
 * TRN-15 : rattrape ce qu'une coupure a manqué, par `after` depuis la fin contiguë du cache. Un curseur qui n'avance
 * pas, ou plus de pages qu'une conversation n'en tient, arrête le rattrapage (A10).
 */
export async function catchUp(
  client: QueryClient,
  api: Pick<IMessagesApi, 'history'>,
  conversationId: string,
): Promise<void> {
  const cached = client.getQueryData<MessagesCache>(messagesKey(conversationId))
  let after = cached === undefined ? undefined : contiguousEnd(cached.items)
  for (let pages = 0; after !== undefined && pages < CATCH_UP_MAX_PAGES; pages += 1) {
    const page = await api.history(conversationId, { after })
    client.setQueryData<MessagesCache>(messagesKey(conversationId), (cache) =>
      cache === undefined ? cache : { ...cache, items: mergeEnvelopes(cache.items, page.items) },
    )
    after = page.next !== null && page.next > after ? page.next : undefined
  }
}

export const CERTIFICATES_ROOT_KEY = ['certificates'] as const

export function certificateKey(serial: string) {
  return [...CERTIFICATES_ROOT_KEY, serial] as const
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
    client.invalidateQueries({ queryKey: CERTIFICATES_ROOT_KEY, refetchType: 'none' }),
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

/**
 * API-02, KEY-20 : les clés servies d'un membre, en cache par membre ; `fresh` relit le serveur. TanStack refuse
 * `undefined` : un 404 se garde en `null`, puis redevient `undefined`.
 */
export async function readUserKeys(
  client: QueryClient,
  api: Pick<IMessagesApi, 'userKeys'>,
  userId: string,
  fresh: boolean,
): Promise<Awaited<ReturnType<IMessagesApi['userKeys']>>> {
  const keys = await client.query({
    queryKey: userKeysKey(userId),
    queryFn: async ({ signal }) => (await api.userKeys(userId, signal)) ?? null,
    staleTime: fresh ? 0 : Number.POSITIVE_INFINITY,
  })
  return keys ?? undefined
}
