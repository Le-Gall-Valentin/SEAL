import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { GroupState } from './groupChain'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useContactRegistry, useContactsVersion } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { useMountedActivityGate } from '@/shared/lib'
import type { StoredEnvelope } from '../api/IMessagesApi'
import { mergeEnvelopes, type MessagesCache, messagesKey, takeBuffered } from './messageCache'
import { useMessagesApi } from './messagesPort'
import { useOpeningRetry } from './useOpeningRetry'
import { useOpeningSources } from './useOpeningSources'
import type { MembershipPeriod } from './receptionRules'
import {
  type MessageView,
  type OpenedEntry,
  openEntry,
  judgeEntryRecipients,
  pendingView,
  present,
} from './verifyIncoming'

/** Ce que le moteur lit de la conversation ouverte : sa vue la plus récente (ADR 0046). */
export interface OpenConversation {
  readonly id: string
  readonly lastServerSeq: number
  readonly memberships: readonly MembershipPeriod[]
  /** GRP-12 : pour un groupe, l'état du journal vérifié après chaque opération, ou `null` (ADR 0051). */
  readonly group?: { readonly history: readonly GroupState[] | null }
}

export interface ConversationMessages {
  /** Fenêtre chargée, triée par `serverSeq` ; `pending` tant qu'un message n'est pas jugé. */
  readonly messages: readonly MessageView[]
  readonly loading: boolean
  readonly failed: boolean
  readonly hasOlder: boolean
  readonly loadOlder: () => Promise<void>
  /** A10 : relit la dernière page après un échec (« Réessayer »). */
  readonly reload: () => void
  /** KEY-51, ADR 0047 décision 12 : rejuge les messages d'un émetteur, après une acceptation de sa clé. */
  readonly rejudgeSender: (senderId: string) => Promise<void>
}

const NO_ENTRIES: ReadonlyMap<number, OpenedEntry> = new Map()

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
  const { id } = conversation

  // Ouvrir la conversation est une action de l'utilisateur : la garde la compte dès le montage.
  const gate = useMountedActivityGate()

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
  const reopen = useCallback(() => {
    failed.current.clear()
    setAttempt((value) => value + 1)
  }, [])
  const retry = useOpeningRetry(gate, 'messages-retry', reopen)

  const sources = useOpeningSources(gate)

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
          const entry = await openEntry({ store, keyring, contacts, ...sources }, item, id)
          retry.succeeded()
          setOpened((current) =>
            current.id === id
              ? { id, entries: new Map(current.entries).set(item.serverSeq, entry) }
              : current,
          )
        } catch (error) {
          // A10 : une panne ou un report laisse ce message `pending` ; les suivants s'ouvrent quand même. Échec
          // fermé, rien n'est affiché (relance : ADR 0061, décision 1).
          failed.current.add(keyOf(item))
          retry.failed(error)
        } finally {
          flight.delete(keyOf(item))
        }
      }
    })()
  }, [items, entries, id, userId, store, contacts, sources, retry, attempt])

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

  // ADR 0046 décision 10 : seuls des destinataires hors des périodes lues demandent une relecture de la vue ; en
  // groupe, un groupSeq au-delà du journal vérifié demande de relire le journal (ADR 0051, décision 9).
  const stale = [...entries.values()].some(
    (entry) => judgeEntryRecipients(entry, conversation) === 'stale',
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

  const { refetch } = query
  const reload = useCallback(() => {
    void refetch()
  }, [refetch])

  // KEY-51 : pour chaque message, le dernier rejugement lancé ; un rejugement plus ancien, fini après lui, a lu un
  // registre périmé et n'écrit pas son verdict.
  const generation = useRef({ last: 0, bySeq: new Map<number, number>() })
  // `senderId` absent : tous les émetteurs.
  const rejudge = useCallback(
    async (senderId?: string) => {
      generation.current.last += 1
      const mine = generation.current.last
      const judged = [...entries].filter(
        ([, entry]) =>
          entry.signed !== null && (senderId === undefined || entry.signed.senderId === senderId),
      )
      for (const [seq] of judged) {
        generation.current.bySeq.set(seq, mine)
      }
      const rejudged = new Map<number, OpenedEntry>()
      for (const [seq, entry] of judged) {
        const signed = entry.signed
        if (signed !== null) {
          // Lecture seule : l'acceptation a déjà écrit le registre (même règle qu'openEntry).
          rejudged.set(seq, {
            ...entry,
            key: await contacts.compare(signed.senderId, signed.senderKey, signed.revoked),
          })
        }
      }
      const current = [...rejudged].filter(([seq]) => generation.current.bySeq.get(seq) === mine)
      setOpened((opened) =>
        opened.id === id ? { id, entries: new Map([...opened.entries, ...current]) } : opened,
      )
    },
    [contacts, entries, id],
  )
  const rejudgeSender = useCallback((senderId: string) => rejudge(senderId), [rejudge])

  // KEY-52, ADR 0054 : une clé adoptée hors de ce fil (panneau « Sécurité de la conversation ») change la version du
  // registre ; les sceaux du fil sont rejugés, en lecture seule.
  const contactsVersion = useContactsVersion(userId)
  const seenVersion = useRef(contactsVersion)
  const rejudgeAll = useEffectEvent(() => {
    void rejudge()
  })
  useEffect(() => {
    if (seenVersion.current !== contactsVersion) {
      seenVersion.current = contactsVersion
      rejudgeAll()
    }
  }, [contactsVersion])

  return {
    messages,
    loading: query.isPending,
    failed: query.isError,
    hasOlder: older !== null,
    loadOlder,
    reload,
    rejudgeSender,
  }
}
