import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useContactRegistry, useContactsVersion } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { useMountedActivityGate } from '@/shared/lib'
import type { ReceiptView } from '../api/IMessagesApi'
import { useMessagesApi } from './messagesPort'
import { markOf, type ReceiptMark } from './receiptMarks'
import { readReceipts, receiptsKey } from './receiptsCache'
import { trustedReceipt } from './receiptTrust'
import { useOpeningSources } from './useOpeningSources'
import type { MessageView } from './verifyIncoming'

const NO_MARKS: ReadonlyMap<string, ReceiptMark> = new Map()

function sameMarks(
  left: ReadonlyMap<string, ReceiptMark>,
  right: ReadonlyMap<string, ReceiptMark>,
): boolean {
  return left.size === right.size && [...left].every(([id, mark]) => right.get(id) === mark)
}

/** A10 : vérifications reprises au plus trois fois de suite, comme l'envoi des accusés. */
const MAX_VERIFY_RETRIES = 3

/** Ses propres messages vérifiés, avec l'empreinte et les autres destinataires qu'un accusé doit couvrir. */
function ownMessages(messages: readonly MessageView[], me: string) {
  const owner = me.toLowerCase()
  return messages.flatMap((message) =>
    message.senderId === owner &&
    message.status === 'verified' &&
    message.payloadHash !== null &&
    message.recipientIds !== null &&
    message.recipientIds.some((recipient) => recipient !== owner)
      ? [
          {
            ...message,
            senderId: owner,
            payloadHash: message.payloadHash,
            recipientIds: message.recipientIds,
          },
        ]
      : [],
  )
}

/**
 * NR-04, NR-05, ADR 0049 (décisions 13, 19 et 22) : « Distribué » ou « Lu » de chacun de ses messages vérifiés. Les
 * accusés se lisent une fois par message (GET /messages/{id}/receipts), après une action de moins d'une minute
 * (AUTH-52), puis suivent `receipt.new`. Chacun n'est cru qu'au terme de {@link trustedReceipt} (échec fermé) ; un
 * accusé qui attendait une lecture (certificat, CRL) se rejuge après la prochaine action.
 */
export function useReceiptMarks(
  messages: readonly MessageView[],
  me: string,
): ReadonlyMap<string, ReceiptMark> {
  const api = useMessagesApi()
  const store = useKeyStore()
  const client = useQueryClient()
  const gate = useMountedActivityGate()
  const contacts = useContactRegistry(me)
  const version = useContactsVersion(me)
  const sources = useOpeningSources(gate)
  const own = useMemo(() => ownMessages(messages, me), [messages, me])
  // Les accusés en cache de chaque message, en tableau stable tant qu'ils ne changent pas (combine).
  const cached = useQueries({
    queries: own.map((message) => ({
      queryKey: receiptsKey(message.messageId),
      queryFn: ({ signal }: { readonly signal: AbortSignal }) =>
        readReceipts(client, api, message.messageId, signal),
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
          queryFn: ({ signal }) => readReceipts(client, api, message.messageId, signal),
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
  const [verifyAttempt, setVerifyAttempt] = useState(0)
  const retries = useRef(0)

  useEffect(() => {
    // Un passage plus récent l'emporte : le précédent, encore en cours, ne publie rien.
    const run = { cancelled: false }
    const deps = { store, contacts, ...sources }
    void (async () => {
      const next = new Map<string, ReceiptMark>()
      let waiting = false
      for (const [index, message] of own.entries()) {
        const verified: ReceiptView[] = []
        for (const receipt of cached[index] ?? []) {
          // KEY-51 : une acceptation de clé change la version du registre, et chaque accusé se rejuge. NR-04 : le
          // verdict vaut pour ce message seul ; servi pour un autre, l'accusé y est rejugé (décision 19).
          const key = `${String(version)}:${message.messageId}:${receipt.recipientId}:${String(receipt.kind)}:${receipt.signature}`
          let believed = verdicts.current.get(key)
          if (believed === undefined) {
            try {
              believed = (await trustedReceipt(deps, receipt, message)) !== null
              verdicts.current.set(key, believed)
            } catch {
              // AUTH-52, A10 : certificat ou CRL qui attend une action, ou panne : non cru, rejugé après l'action.
              waiting = true
              believed = false
            }
          }
          if (believed) {
            verified.push(receipt)
          }
        }
        const mark = markOf(message.recipientIds, me, verified)
        if (mark !== null) {
          next.set(message.messageId, mark)
        }
      }
      if (run.cancelled) {
        return
      }
      // Mêmes marques : rien ne change, et aucun rendu de plus (un tableau de messages recréé à chaque rendu bouclerait).
      setMarks((current) =>
        sameMarks(current, next) ? current : next.size === 0 ? NO_MARKS : next,
      )
      if (!waiting) {
        retries.current = 0
      } else if (retries.current < MAX_VERIFY_RETRIES) {
        // A10 : la garde relance aussitôt si l'action est récente ; une panne qui dure ne boucle donc pas sans fin.
        retries.current += 1
        gate.run('receipts-verify', () => {
          setVerifyAttempt((value) => value + 1)
        })
      }
    })()
    return () => {
      run.cancelled = true
    }
  }, [own, cached, me, store, contacts, sources, gate, version, verifyAttempt])

  return marks
}
