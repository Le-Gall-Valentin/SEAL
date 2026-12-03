import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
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

/** Accusés envoyés depuis le chargement de la page, par cache de requêtes : rouvrir un fil ne les renvoie pas. */
const SENT = new WeakMap<QueryClient, Set<string>>()

function sentOf(client: QueryClient): Set<string> {
  const known = SENT.get(client)
  if (known !== undefined) {
    return known
  }
  const created = new Set<string>()
  SENT.set(client, created)
  return created
}

/**
 * NR-04, ADR 0049 (décision 9) : le lecteur accuse les messages ouverts de la conversation. DELIVERED part dès qu'un
 * message des autres est vérifié ; READ jusqu'au pointeur de lecture `upTo`, aux conditions du pointeur (action de
 * moins d'une minute, onglet visible), sinon à la prochaine action. Chaque accusé est signé par l'IK du trousseau ;
 * sans trousseau ni certificat sur l'appareil, rien ne part (échec fermé). Un envoi en échec se retente à la prochaine
 * action.
 */
export function useReceiptSender(
  conversationId: string,
  messages: readonly MessageView[],
  me: string,
  upTo: number | null,
): void {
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
    const sent = sentOf(client)
    const readAllowed = gate.recent()
    const due = receiptsDue(messages, me, upTo, sent, readAllowed)
    if (!readAllowed && receiptsDue(messages, me, upTo, sent, true).length > due.length) {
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
        const at = clock.now()
        const signed = await Promise.all(
          batch.map(({ kind, message }) =>
            signReceipt(keyring, {
              kind,
              messageId: message.messageId,
              conversationId: conversationId.toLowerCase(),
              recipientCertSerial: serial,
              payloadHash: message.payloadHash,
              at,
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
  }, [messages, me, upTo, conversationId, attempt, api, store, client, clock, gate])
}
