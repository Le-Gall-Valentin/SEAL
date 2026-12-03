import type { QueryClient } from '@tanstack/react-query'
import type { ReceiptView } from '../api/IMessagesApi'
import { RECEIPT } from '../api/messagesApi'

/** NR-05 : accusés d'un de ses messages, en cache de requêtes. */
export function receiptsKey(messageId: string) {
  return ['receipts', messageId.toLowerCase()] as const
}

/**
 * NR-05 : accusés relayés par `receipt.new`, ajoutés à ceux d'un message déjà lus ; un accusé par destinataire et par
 * type. Un message dont les accusés n'ont pas encore été lus est ignoré : la lecture les rendra tous (ADR 0049).
 */
export function receiveReceipts(client: QueryClient, receipts: readonly ReceiptView[]): void {
  for (const receipt of receipts) {
    client.setQueryData<readonly ReceiptView[]>(receiptsKey(receipt.messageId), (current) =>
      current === undefined ||
      current.some(
        (known) => known.recipientId === receipt.recipientId && known.kind === receipt.kind,
      )
        ? current
        : [...current, receipt],
    )
  }
}

/** NR-05, SEC-01 : accusés de `receipt.new`, lus strictement un par un ; un accusé hors schéma est écarté. */
export function receiveRelayedReceipts(client: QueryClient, relayed: readonly unknown[]): void {
  receiveReceipts(
    client,
    relayed.flatMap((raw) => {
      const parsed = RECEIPT.safeParse(raw)
      return parsed.success ? [parsed.data] : []
    }),
  )
}
