import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useContactRegistry } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { type ActivityGate, createActivityGate, useClock } from '@/shared/lib'
import type { RecordedCertificate, StoredEnvelope } from '../api/IMessagesApi'
import {
  certificateKey,
  mergeEnvelopes,
  type MessagesCache,
  messagesKey,
  takeBuffered,
} from './messageCache'
import { useMessagesApi } from './messagesPort'
import { judgeRecipients, type MembershipPeriod } from './receptionRules'
import {
  claimedSenderOf,
  type MessageView,
  type OpenedEntry,
  openEntry,
  present,
} from './verifyIncoming'

/** Ce que le moteur lit de la conversation ouverte : sa vue la plus récente (ADR 0046). */
export interface OpenConversation {
  readonly id: string
  readonly lastServerSeq: number
  readonly memberships: readonly MembershipPeriod[]
}

export interface ConversationMessages {
  /** Fenêtre chargée, triée par `serverSeq` ; `pending` tant qu'un message n'est pas jugé. */
  readonly messages: readonly MessageView[]
  readonly loading: boolean
  readonly failed: boolean
  readonly hasOlder: boolean
  loadOlder(): Promise<void>
  /** KEY-51, ADR 0047 décision 12 : rejuge les messages d'un émetteur, après une acceptation de sa clé. */
  rejudgeSender(senderId: string): Promise<void>
}

/** AUTH-52 : un certificat inconnu attend une action de l'utilisateur ; le message reste `pending`. */
class DeferredOpening extends Error {
  override readonly name = 'DeferredOpening'
}

const NO_ENTRIES: ReadonlyMap<number, OpenedEntry> = new Map()

function pendingView(item: StoredEnvelope): MessageView {
  const messageId = item.envelope['messageId']
  return {
    messageId:
      typeof messageId === 'string' ? messageId.toLowerCase() : `#${String(item.serverSeq)}`,
    serverSeq: item.serverSeq,
    serverReceivedAt: item.serverReceivedAt,
    status: 'pending',
    senderId: null,
    claimedSenderId: claimedSenderOf(item.envelope),
    body: null,
    signerIkPublic: null,
  }
}

/**
 * CDC 7.7, CNV-05 : la conversation ouverte. Les enveloppes, chiffrées, vivent dans le cache de requêtes ; le texte
 * déchiffré vit dans l'état de ce hook, pour cette seule conversation, et disparaît avec elle (KEY-41, ADR 0047
 * point 2). Chaque message s'ouvre une fois, les plus récents d'abord ; une panne ou un certificat inconnu sur une page
 * passive (AUTH-52) le laissent `pending` jusqu'à la prochaine action. Un message au-delà de la vue lue, aux
 * destinataires inconnus, reste `pending` et appelle `onPeriodsStale` une fois, sans requête (ADR 0046, décision 10).
 */
export function useConversationMessages(
  conversation: OpenConversation,
  userId: string,
  onPeriodsStale?: () => void,
): ConversationMessages {
  const api = useMessagesApi()
  const store = useKeyStore()
  const contacts = useContactRegistry(userId)
  const client = useQueryClient()
  const clock = useClock()
  const { id } = conversation

  // Ouvrir la conversation est une action de l'utilisateur : la garde la compte dès le montage.
  const gate = useRef<ActivityGate | null>(null)
  useEffect(() => {
    const created = createActivityGate({ now: () => clock.now(), actedAt: clock.now() })
    gate.current = created
    return () => {
      created.dispose()
      gate.current = null
    }
  }, [clock])

  const query = useQuery({
    queryKey: messagesKey(id),
    queryFn: async ({ signal }): Promise<MessagesCache> => {
      const page = await api.history(id, {}, signal)
      // TRN-15 : les messages relayés pendant cette lecture s'y ajoutent.
      return { items: mergeEnvelopes(page.items, takeBuffered(client, id)), older: page.next }
    },
    staleTime: Number.POSITIVE_INFINITY,
  })

  const [opened, setOpened] = useState<{
    readonly id: string
    readonly entries: ReadonlyMap<number, OpenedEntry>
  }>({ id, entries: NO_ENTRIES })
  // KEY-41 : une autre conversation ouverte efface aussitôt les textes de la précédente.
  if (opened.id !== id) {
    setOpened({ id, entries: NO_ENTRIES })
  }
  const entries = opened.id === id ? opened.entries : NO_ENTRIES
  const inFlight = useRef(new Set<string>())
  const failed = useRef(new Set<string>())
  const [attempt, setAttempt] = useState(0)
  const retryLater = useCallback(() => {
    gate.current?.run('messages-retry', () => {
      failed.current.clear()
      setAttempt((value) => value + 1)
    })
  }, [])

  const certificate = useCallback(
    async (serial: string): Promise<RecordedCertificate | undefined> => {
      const key = certificateKey(serial)
      const state = client.getQueryState(key)
      const cached = state?.data !== undefined && !state.isInvalidated
      if (!cached && gate.current?.recent() !== true) {
        throw new DeferredOpening()
      }
      // TanStack refuse `undefined` : un 404 se garde en `null`, puis redevient `undefined` (7.7 étape 6).
      const recorded = await client.query({
        queryKey: key,
        queryFn: async ({ signal }) => (await api.certificate(serial, signal)) ?? null,
        staleTime: Number.POSITIVE_INFINITY,
      })
      return recorded ?? undefined
    },
    [api, client],
  )

  const items = query.data?.items
  useEffect(() => {
    const flight = inFlight.current
    const keyOf = (item: StoredEnvelope) => `${id}:${String(item.serverSeq)}`
    const toOpen = (items ?? [])
      .filter(
        (item) =>
          !entries.has(item.serverSeq) &&
          !flight.has(keyOf(item)) &&
          !failed.current.has(keyOf(item)),
      )
      .sort((left, right) => right.serverSeq - left.serverSeq)
    if (toOpen.length === 0) {
      return
    }
    toOpen.forEach((item) => flight.add(keyOf(item)))
    void (async () => {
      let keyring
      try {
        keyring = await store.loadKeyring(userId)
      } catch {
        keyring = undefined
      }
      // Échec fermé : sans trousseau, rien ne s'ouvre et tout reste `pending`.
      if (keyring === undefined) {
        toOpen.forEach((item) => flight.delete(keyOf(item)))
        return
      }
      for (const item of toOpen) {
        try {
          const entry = await openEntry({ store, keyring, contacts, certificate }, item, id)
          setOpened((current) =>
            current.id === id
              ? { id, entries: new Map(current.entries).set(item.serverSeq, entry) }
              : current,
          )
        } catch {
          // A10 : une panne ou un report laisse ce message `pending`, retenté à la prochaine action ; les suivants
          // s'ouvrent quand même. Échec fermé, rien n'est affiché.
          failed.current.add(keyOf(item))
          retryLater()
        } finally {
          flight.delete(keyOf(item))
        }
      }
    })()
  }, [items, entries, id, userId, store, contacts, certificate, retryLater, attempt])

  const messages = useMemo(() => {
    const waiting = (items ?? []).filter((item) => !entries.has(item.serverSeq))
    const judged = present(
      [...entries.values()],
      conversation,
      waiting.map((item) => item.serverSeq),
    )
    return [...judged, ...waiting.map(pendingView)].sort(
      (left, right) => left.serverSeq - right.serverSeq,
    )
  }, [entries, items, conversation])

  // ADR 0046 décision 10 : seuls des destinataires hors des périodes lues demandent une relecture de la vue.
  const stale = [...entries.values()].some(
    (entry) =>
      entry.signed !== null &&
      judgeRecipients(
        entry.signed.recipientIds,
        conversation.memberships,
        conversation.lastServerSeq,
        entry.serverSeq,
      ) === 'stale',
  )
  const notify = useEffectEvent(() => onPeriodsStale?.())
  useEffect(() => {
    if (stale) {
      notify()
    }
  }, [stale, conversation.lastServerSeq])

  const older = query.data?.older ?? null
  const loadingOlder = useRef<Promise<void> | null>(null)
  const loadOlder = useCallback(() => {
    if (older === null) {
      return Promise.resolve()
    }
    // Une seule page ancienne lue à la fois : un second clic attend la même.
    loadingOlder.current ??= api
      .history(id, { before: older })
      .then((page) => {
        client.setQueryData<MessagesCache>(messagesKey(id), (cache) =>
          cache === undefined
            ? cache
            : { items: mergeEnvelopes(cache.items, page.items), older: page.next },
        )
      })
      .finally(() => {
        loadingOlder.current = null
      })
    return loadingOlder.current
  }, [api, client, id, older])

  const rejudgeSender = useCallback(
    async (senderId: string) => {
      const rejudged = new Map<number, OpenedEntry>()
      for (const [seq, entry] of entries) {
        if (entry.signed?.senderId === senderId) {
          // Lecture seule : l'acceptation a déjà écrit le registre (même règle qu'openEntry).
          rejudged.set(seq, {
            ...entry,
            key: await contacts.compare(senderId, entry.signed.senderKey, entry.signed.revoked),
          })
        }
      }
      setOpened((current) =>
        current.id === id ? { id, entries: new Map([...current.entries, ...rejudged]) } : current,
      )
    },
    [contacts, entries, id],
  )

  return {
    messages,
    loading: query.isPending,
    failed: query.isError,
    hasOlder: older !== null,
    loadOlder,
    rejudgeSender,
  }
}
