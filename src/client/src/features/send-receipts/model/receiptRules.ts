import type { MessageStatus, MessageView } from '@/entities/message'

/** NR-04 : 1 DELIVERED (déchiffré et vérifié), 2 READ (affiché). */
export type ReceiptKind = 1 | 2

/** Un accusé à envoyer, pour un message dont la signature est vérifiée. */
export interface DueReceipt {
  readonly kind: ReceiptKind
  readonly message: MessageView & { readonly payloadHash: Uint8Array }
}

/** ADR 0049 (décision 9) : états d'un message à signature vérifiée ; `replayed` a déjà été accusé une fois. */
const ACKNOWLEDGED: ReadonlySet<MessageStatus> = new Set([
  'verified',
  'key_changed',
  'recipients_mismatch',
  'gap',
  'clock_skew',
])

/** Clé d'un accusé envoyé, une par type et par message. */
export function sentKey(kind: ReceiptKind, messageId: string): string {
  return `${String(kind)}:${messageId}`
}

/**
 * NR-04, ADR 0049 (décision 9) : DELIVERED pour chaque message d'un autre à signature vérifiée (sauf `replayed`) ;
 * READ en plus, jusqu'au pointeur de lecture `upTo`, quand la lecture est permise (action récente, onglet visible).
 * Jamais pour ses propres messages, jamais deux fois.
 */
export function receiptsDue(
  messages: readonly MessageView[],
  me: string,
  upTo: number | null,
  sent: ReadonlySet<string>,
  readAllowed: boolean,
): DueReceipt[] {
  const owner = me.toLowerCase()
  return messages.flatMap((message) => {
    const payloadHash = message.payloadHash
    if (
      payloadHash === null ||
      message.senderId === null ||
      message.senderId === owner ||
      !ACKNOWLEDGED.has(message.status)
    ) {
      return []
    }
    const signed = { ...message, payloadHash }
    const due: DueReceipt[] = []
    if (!sent.has(sentKey(1, message.messageId))) {
      due.push({ kind: 1, message: signed })
    }
    if (
      readAllowed &&
      upTo !== null &&
      message.serverSeq <= upTo &&
      !sent.has(sentKey(2, message.messageId))
    ) {
      due.push({ kind: 2, message: signed })
    }
    return due
  })
}
