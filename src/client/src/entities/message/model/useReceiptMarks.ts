import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { verifyReceiptFrom } from '@/shared/crypto'
import { useMountedActivityGate } from '@/shared/lib'
import type { ReceiptView } from '../api/IMessagesApi'
import { useMessagesApi } from './messagesPort'
import { readCertificate } from './openerSupport'
import { markOf, type ReceiptMark } from './receiptMarks'
import { receiptsKey } from './receiptsCache'
import type { MessageView } from './verifyIncoming'

const NO_MARKS: ReadonlyMap<string, ReceiptMark> = new Map()

/** Ses propres messages vérifiés, avec l'empreinte et les autres destinataires qu'un accusé doit couvrir. */
function ownMessages(messages: readonly MessageView[], me: string) {
  const owner = me.toLowerCase()
  return messages.flatMap((message) =>
    message.senderId === owner &&
    message.status === 'verified' &&
    message.payloadHash !== null &&
    message.recipientIds !== null &&
    message.recipientIds.some((recipient) => recipient !== owner)
      ? [{ ...message, payloadHash: message.payloadHash, recipientIds: message.recipientIds }]
      : [],
  )
}

/**
 * NR-04, NR-05, ADR 0049 (décision 13) : « Distribué » ou « Lu » de chacun de ses messages vérifiés. Les accusés se
 * lisent une fois par message (GET /messages/{id}/receipts), après une action de moins d'une minute (AUTH-52), puis
 * suivent `receipt.new`. Chacun n'est cru qu'après vérification de son certificat et de sa signature (échec fermé).
 */
export function useReceiptMarks(
  messages: readonly MessageView[],
  me: string,
): ReadonlyMap<string, ReceiptMark> {
  const api = useMessagesApi()
  const store = useKeyStore()
  const client = useQueryClient()
  const gate = useMountedActivityGate()
  const own = useMemo(() => ownMessages(messages, me), [messages, me])
  // Les accusés en cache de chaque message, en tableau stable tant qu'ils ne changent pas (combine).
  const cached = useQueries({
    queries: own.map((message) => ({
      queryKey: receiptsKey(message.messageId),
      queryFn: ({ signal }: { readonly signal: AbortSignal }) =>
        api.receipts(message.messageId, signal),
      // AUTH-52 : jamais lus d'eux-mêmes ; l'effet ci-dessous les lit après une action.
      enabled: false,
      staleTime: Number.POSITIVE_INFINITY,
    })),
    combine: (results) => results.map((result) => result.data),
  })
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(new Set<string>())

  useEffect(() => {
    const missing = own.filter(
      (message, index) => cached[index] === undefined && !inFlight.current.has(message.messageId),
    )
    if (missing.length === 0) {
      return
    }
    if (!gate.recent()) {
      gate.run('receipts-read', () => {
        setAttempt((value) => value + 1)
      })
      return
    }
    for (const message of missing) {
      inFlight.current.add(message.messageId)
      void client
        .query({
          queryKey: receiptsKey(message.messageId),
          queryFn: ({ signal }) => api.receipts(message.messageId, signal),
          staleTime: Number.POSITIVE_INFINITY,
        })
        .catch(() => {
          // A10 : une lecture en échec se retente à la prochaine action ; rien n'est montré d'ici là.
          gate.run('receipts-read', () => {
            setAttempt((value) => value + 1)
          })
        })
        .finally(() => inFlight.current.delete(message.messageId))
    }
  }, [own, cached, gate, client, api, attempt])

  const [marks, setMarks] = useState<ReadonlyMap<string, ReceiptMark>>(NO_MARKS)
  const verdicts = useRef(new Map<string, boolean>())

  useEffect(() => {
    // Un passage plus récent l'emporte : le précédent, encore en cours, ne publie rien.
    const run = { cancelled: false }
    void (async () => {
      const next = new Map<string, ReceiptMark>()
      for (const [index, message] of own.entries()) {
        const receipts: readonly ReceiptView[] = cached[index] ?? []
        const verified: ReceiptView[] = []
        for (const receipt of receipts) {
          if (await believed(receipt, message.messageId, message.payloadHash)) {
            verified.push(receipt)
          }
        }
        const mark = markOf(message.recipientIds, me, verified)
        if (mark !== null) {
          next.set(message.messageId, mark)
        }
      }
      if (!run.cancelled) {
        setMarks(next.size === 0 ? NO_MARKS : next)
      }
    })()
    return () => {
      run.cancelled = true
    }

    /** Un accusé vérifié une fois ne l'est pas deux fois ; un certificat illisible laisse l'accusé non cru. */
    async function believed(
      receipt: ReceiptView,
      messageId: string,
      payloadHash: Uint8Array,
    ): Promise<boolean> {
      if (receipt.messageId !== messageId) {
        return false
      }
      const key = `${receipt.messageId}:${receipt.recipientId}:${String(receipt.kind)}:${receipt.signature}`
      const known = verdicts.current.get(key)
      if (known !== undefined) {
        return known
      }
      try {
        const recorded = await readCertificate(
          client,
          api,
          receipt.recipientCertSerial,
          gate.recent(),
        )
        if (recorded === undefined) {
          verdicts.current.set(key, false)
          return false
        }
        const { revokedAt, ...certificate } = recorded
        const ok = await verifyReceiptFrom(store, receipt, { certificate, revokedAt }, payloadHash)
        verdicts.current.set(key, ok)
        return ok
      } catch {
        return false
      }
    }
  }, [own, cached, me, client, api, store, gate])

  return marks
}
