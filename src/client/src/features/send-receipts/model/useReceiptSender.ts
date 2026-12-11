import { useCurrentPrivacy } from '@/entities/preferences'
import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useKeyStore } from '@/entities/keyring'
import type { MessageView } from '@/entities/message'
import { ownCertificateSerial, signReceipt } from '@/shared/crypto'
import { useClock, useMountedActivityGate } from '@/shared/lib'
import { receiptsDue, sentKey } from './receiptRules'
import { useSendReceiptsApi } from './sendReceiptsPort'

/** ADR 0049 (décision 10) : un lot de 50 accusés au plus par trame. */
const BATCH = 50

/** A10 : comme le pointeur de lecture, trois reprises consécutives au plus après un échec. */
const MAX_RETRIES = 3

/**
 * Accusés envoyés depuis le chargement de la page, par cache de requêtes et par compte : rouvrir un fil ne les renvoie
 * pas, et un autre compte du même onglet accuse ce qui le concerne (audit F15).
 */
const SENT = new WeakMap<QueryClient, Map<string, Set<string>>>()

function sentOf(client: QueryClient, me: string): Set<string> {
  let accounts = SENT.get(client)
  if (accounts === undefined) {
    accounts = new Map()
    SENT.set(client, accounts)
  }
  const owner = me.toLowerCase()
  let known = accounts.get(owner)
  if (known === undefined) {
    known = new Set()
    accounts.set(owner, known)
  }
  return known
}

/** Une conversation dont des messages s'accusent : READ jusqu'à `upTo`, ou DELIVERED seul si `upTo` est `null`. */
interface ReceiptSource {
  readonly conversationId: string
  readonly messages: readonly MessageView[]
  readonly upTo: number | null
}

/**
 * NR-04, ADR 0049 (décision 9) : le lecteur accuse les messages ouverts de la conversation. DELIVERED part dès qu'un
 * message des autres est vérifié ; READ jusqu'au pointeur de lecture `upTo`, aux conditions du pointeur (action de
 * moins d'une minute, onglet visible), sinon à la prochaine action.
 */
export function useReceiptSender(
  conversationId: string,
  messages: readonly MessageView[],
  me: string,
  upTo: number | null,
): void {
  // ACC-06, NR-04 : READ seulement si les accusés de lecture sont activés, et lus (échec fermé) ; DELIVERED toujours.
  const readReceipts = useCurrentPrivacy()?.readReceipts === true
  const readUpTo = readReceipts ? upTo : null
  const sources = useMemo(
    () => [{ conversationId, messages, upTo: readUpTo }],
    [conversationId, messages, readUpTo],
  )
  useReceiptBatches(sources, me)
}

/**
 * NR-04, ADR 0049 (décision 17) : le dernier message de chaque aperçu de la liste, vérifié par la liste, reçoit son
 * DELIVERED sans attendre qu'on ouvre la conversation ; jamais de READ depuis un aperçu.
 */
export function usePreviewReceipts(previews: ReadonlyMap<string, MessageView>, me: string): void {
  const sources = useMemo(
    () =>
      [...previews].map(([conversationId, message]) => ({
        conversationId,
        messages: [message],
        upTo: null,
      })),
    [previews],
  )
  useReceiptBatches(sources, me)
}

/**
 * NR-04, ADR 0049 (décisions 9, 10 et 19) : signe et envoie par lots de 50 les accusés dus. Chaque accusé est signé par
 * l'IK du trousseau, daté au plus tôt de l'arrivée signée du message (une horloge d'appareil en retard ne le fait pas
 * refuser) ; sans trousseau ni certificat sur l'appareil, rien ne part (échec fermé). Un envoi en échec se retente à la
 * prochaine action.
 */
function useReceiptBatches(sources: readonly ReceiptSource[], me: string): void {
  const api = useSendReceiptsApi()
  const store = useKeyStore()
  const client = useQueryClient()
  const clock = useClock()
  const gate = useMountedActivityGate()
  const [attempt, setAttempt] = useState(0)
  const inFlight = useRef(false)
  const failures = useRef(0)

  useEffect(() => {
    if (inFlight.current) {
      return
    }
    const sent = sentOf(client, me)
    const readAllowed = gate.recent()
    const dueOf = (allowed: boolean) =>
      sources.flatMap((source) =>
        receiptsDue(source.messages, me, source.upTo, sent, allowed).map((receipt) => ({
          ...receipt,
          conversationId: source.conversationId.toLowerCase(),
        })),
      )
    const due = dueOf(readAllowed)
    if (!readAllowed && dueOf(true).length > due.length) {
      // AUTH-52 : les READ attendent la prochaine action.
      gate.run('receipts-read', () => {
        setAttempt((value) => value + 1)
      })
    }
    if (due.length === 0 || failures.current > MAX_RETRIES) {
      return
    }
    inFlight.current = true
    void (async () => {
      let delivered = false
      try {
        const keyring = await store.loadKeyring(me)
        const serial = await ownCertificateSerial(store, me)
        if (keyring === undefined || serial === undefined) {
          return
        }
        const batch = due.slice(0, BATCH)
        const now = clock.now()
        const signed = await Promise.all(
          batch.map(({ kind, message, conversationId }) =>
            signReceipt(keyring, {
              kind,
              messageId: message.messageId,
              conversationId,
              recipientCertSerial: serial,
              payloadHash: message.payloadHash,
              at: Math.max(now, message.serverReceivedAt),
            }),
          ),
        )
        await api.send(signed)
        batch.forEach(({ kind, message }) => sent.add(sentKey(kind, message.messageId)))
        delivered = true
        failures.current = 0
      } catch {
        // A10 : un envoi en échec se retente sous la garde d'activité, trois fois de suite au plus, jamais en boucle.
        failures.current += 1
        if (failures.current <= MAX_RETRIES) {
          gate.run('receipts-retry', () => {
            setAttempt((value) => value + 1)
          })
        }
      } finally {
        inFlight.current = false
        if (delivered) {
          // Un lot au-delà de 50, ou des messages arrivés pendant l'envoi, partent au passage suivant.
          setAttempt((value) => value + 1)
        }
      }
    })()
  }, [sources, me, attempt, api, store, client, clock, gate])
}
