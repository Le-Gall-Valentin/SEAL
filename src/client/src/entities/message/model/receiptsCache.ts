import type { QueryClient } from '@tanstack/react-query'
import type { IMessagesApi, ReceiptView } from '../api/IMessagesApi'
import { parseRelayedReceipts } from '../api/messagesApi'

/** NR-05 : accusés d'un de ses messages, en cache de requêtes. */
export function receiptsKey(messageId: string) {
  return ['receipts', messageId.toLowerCase()] as const
}

/** TRN-15 : au plus deux accusés par destinataire d'un groupe de 50, relayés pendant la première lecture. */
const BUFFERED_MAX = 100

const BUFFERS = new WeakMap<QueryClient, Map<string, ReceiptView[]>>()

function buffersOf(client: QueryClient): Map<string, ReceiptView[]> {
  let buffers = BUFFERS.get(client)
  if (buffers === undefined) {
    buffers = new Map()
    BUFFERS.set(client, buffers)
  }
  return buffers
}

/** Un accusé par destinataire et par type, le premier gardé. */
function merged(
  known: readonly ReceiptView[],
  added: readonly ReceiptView[],
): readonly ReceiptView[] {
  const result = [...known]
  for (const receipt of added) {
    if (
      !result.some(
        (other) => other.recipientId === receipt.recipientId && other.kind === receipt.kind,
      )
    ) {
      result.push(receipt)
    }
  }
  return result
}

/**
 * NR-05, TRN-15 : la première lecture des accusés d'un message, à laquelle s'ajoutent ceux relayés pendant qu'elle
 * était en cours (sans quoi `receipt.new` serait perdu jusqu'au rechargement).
 */
export async function readReceipts(
  client: QueryClient,
  api: IMessagesApi,
  messageId: string,
  signal: AbortSignal,
): Promise<readonly ReceiptView[]> {
  const read = await api.receipts(messageId, signal)
  const key = receiptsKey(messageId)[1]
  const buffers = buffersOf(client)
  const waiting = buffers.get(key) ?? []
  buffers.delete(key)
  return merged(read, waiting)
}

/**
 * NR-05 : accusés relayés par `receipt.new`, ajoutés à ceux d'un message déjà lus. Pendant la première lecture, ils
 * attendent d'y être fusionnés (borné) ; un message dont les accusés ne sont pas lus du tout est ignoré : la lecture
 * les rendra tous (ADR 0049).
 */
export function receiveReceipts(client: QueryClient, receipts: readonly ReceiptView[]): void {
  for (const receipt of receipts) {
    const key = receiptsKey(receipt.messageId)
    if (client.getQueryData(key) === undefined) {
      if (client.getQueryState(key)?.fetchStatus === 'fetching') {
        const buffers = buffersOf(client)
        buffers.set(key[1], [...(buffers.get(key[1]) ?? []), receipt].slice(-BUFFERED_MAX))
      }
      continue
    }
    client.setQueryData<readonly ReceiptView[]>(key, (current) =>
      current === undefined ? current : merged(current, [receipt]),
    )
  }
}

/** NR-05, SEC-01, ADR 0012 : accusés de `receipt.new`, lus strictement par `api/`, puis rangés. */
export function receiveRelayedReceipts(client: QueryClient, relayed: readonly unknown[]): void {
  receiveReceipts(client, parseRelayedReceipts(relayed))
}
