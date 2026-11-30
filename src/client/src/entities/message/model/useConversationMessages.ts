import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useContactRegistry } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import type { RecordedCertificate, StoredEnvelope } from '../api/IMessagesApi'
import { certificateKey, mergeEnvelopes, type MessagesCache, messagesKey } from './messageCache'
import { useMessagesApi } from './messagesPort'
import type { MembershipPeriod } from './receptionRules'
import { type MessageView, type OpenedEntry, openEntry, present } from './verifyIncoming'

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
  /** KEY-51 : accepte la nouvelle clé montrée de ce contact, puis rejuge ses messages. */
  acceptKey(senderId: string, shownIkPublic: Uint8Array): Promise<void>
}

function pendingView(item: StoredEnvelope): MessageView {
  const messageId = item.envelope['messageId']
  return {
    messageId:
      typeof messageId === 'string' ? messageId.toLowerCase() : `#${String(item.serverSeq)}`,
    serverSeq: item.serverSeq,
    serverReceivedAt: item.serverReceivedAt,
    status: 'pending',
    senderId: null,
    body: null,
  }
}

/**
 * CDC 7.7, CNV-05 : la conversation ouverte. Les enveloppes, chiffrées, vivent dans le cache de requêtes ; le texte
 * déchiffré vit dans l'état de ce hook et disparaît avec lui (KEY-41, ADR 0047 point 2). Un message au-delà de la vue
 * lue, aux destinataires inconnus, reste `pending` et appelle `onPeriodsStale` une fois, sans requête (ADR 0046,
 * décision 10).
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
  const { id } = conversation
  const query = useQuery({
    queryKey: messagesKey(id),
    queryFn: async ({ signal }): Promise<MessagesCache> => {
      const page = await api.history(id, {}, signal)
      return { items: mergeEnvelopes([], page.items), older: page.next }
    },
    staleTime: Number.POSITIVE_INFINITY,
  })
  const [opened, setOpened] = useState<{
    readonly id: string
    readonly entries: ReadonlyMap<number, OpenedEntry>
  }>({ id, entries: new Map() })
  const entries = useMemo(
    () => (opened.id === id ? opened.entries : new Map<number, OpenedEntry>()),
    [opened, id],
  )
  const opening = useRef(new Set<string>())

  const certificate = useCallback(
    (serial: string): Promise<RecordedCertificate | undefined> =>
      client.query({
        queryKey: certificateKey(serial),
        queryFn: ({ signal }) => api.certificate(serial, signal),
        staleTime: Number.POSITIVE_INFINITY,
      }),
    [api, client],
  )

  const items = query.data?.items
  useEffect(() => {
    const abort = new AbortController()
    const started = opening.current
    const toOpen = (items ?? []).filter((item) => !started.has(`${id}:${String(item.serverSeq)}`))
    if (toOpen.length === 0) {
      return
    }
    toOpen.forEach((item) => started.add(`${id}:${String(item.serverSeq)}`))
    void (async () => {
      const keyring = await store.loadKeyring(userId)
      // Échec fermé : sans trousseau, rien ne s'ouvre et tout reste `pending`.
      if (keyring === undefined) {
        return
      }
      for (const item of toOpen) {
        let entry: OpenedEntry
        try {
          entry = await openEntry({ store, keyring, contacts, certificate }, item, id)
        } catch {
          // A10 : une panne (réseau, trousseau) laisse ce message `pending`, rouvert au prochain changement, sans
          // bloquer les suivants ; échec fermé, rien n'est affiché.
          started.delete(`${id}:${String(item.serverSeq)}`)
          continue
        }
        if (abort.signal.aborted) {
          return
        }
        setOpened((current) => ({
          id,
          entries: new Map(current.id === id ? current.entries : []).set(item.serverSeq, entry),
        }))
      }
    })()
    return () => {
      abort.abort()
      toOpen.forEach((item) => started.delete(`${id}:${String(item.serverSeq)}`))
    }
  }, [items, id, userId, store, contacts, certificate])

  const messages = useMemo(() => {
    const judged = present([...entries.values()], conversation)
    const waiting = (items ?? []).filter((item) => !entries.has(item.serverSeq)).map(pendingView)
    return [...judged, ...waiting].sort((left, right) => left.serverSeq - right.serverSeq)
  }, [entries, items, conversation])

  const stale = messages.some(
    (message) => message.status === 'pending' && entries.has(message.serverSeq),
  )
  const notify = useEffectEvent(() => onPeriodsStale?.())
  useEffect(() => {
    if (stale) {
      notify()
    }
  }, [stale, conversation.lastServerSeq])

  const older = query.data?.older ?? null
  const loadOlder = useCallback(async () => {
    if (older === null) {
      return
    }
    const page = await api.history(id, { before: older })
    client.setQueryData<MessagesCache>(messagesKey(id), (cache) =>
      cache === undefined
        ? cache
        : { items: mergeEnvelopes(cache.items, page.items), older: page.next },
    )
  }, [api, client, id, older])

  const acceptKey = useCallback(
    async (senderId: string, shownIkPublic: Uint8Array) => {
      await contacts.accept(senderId, shownIkPublic)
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
    acceptKey,
  }
}
