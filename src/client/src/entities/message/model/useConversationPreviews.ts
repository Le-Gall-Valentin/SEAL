import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useContactRegistry, useContactsVersion } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { useMountedActivityGate } from '@/shared/lib'
import type { StoredEnvelope } from '../api/IMessagesApi'
import { useMessagesApi } from './messagesPort'
import { readCertificate } from './openerSupport'
import type { MembershipPeriod } from './receptionRules'
import {
  type MessageView,
  type OpenedEntry,
  openEntry,
  pendingView,
  present,
} from './verifyIncoming'

/** CNV-04 : ce que l'aperçu lit d'une conversation de la liste. */
export interface PreviewSource {
  readonly id: string
  readonly lastServerSeq: number
  readonly memberships: readonly MembershipPeriod[]
  readonly lastEnvelope: StoredEnvelope | null
}

const keyOf = (userId: string, source: PreviewSource, envelope: StoredEnvelope) =>
  `${userId}:${source.id}:${String(envelope.serverSeq)}`

/**
 * CNV-04, ADR 0048 (décision 6) : l'aperçu de chaque conversation, sa dernière enveloppe ouverte par le moteur de 7.7,
 * aux règles du fil : chaque enveloppe s'ouvre une fois, un certificat inconnu ne se lit qu'après une action récente
 * (AUTH-52), une panne laisse `pending` jusqu'à la prochaine action. Le texte vit dans l'état de ce hook, en mémoire
 * seulement (KEY-41).
 */
export function useConversationPreviews(
  conversations: readonly PreviewSource[],
  userId: string,
): ReadonlyMap<string, MessageView> {
  const api = useMessagesApi()
  const store = useKeyStore()
  const contacts = useContactRegistry(userId)
  const client = useQueryClient()
  const gate = useMountedActivityGate()
  const version = useContactsVersion(userId)
  const [opened, setOpened] = useState<ReadonlyMap<string, OpenedEntry>>(new Map())
  // Les aperçus encore affichés, au rendu le plus récent : un passage lent de l'effet ne purge pas un aperçu plus neuf.
  const live = useRef(new Set<string>())
  useEffect(() => {
    live.current = new Set(
      conversations.flatMap((source) =>
        source.lastEnvelope === null ? [] : [keyOf(userId, source, source.lastEnvelope)],
      ),
    )
  }, [conversations, userId])
  const inFlight = useRef(new Set<string>())
  const failed = useRef(new Set<string>())
  const [attempt, setAttempt] = useState(0)
  const retryLater = useCallback(() => {
    gate.run('previews-retry', () => {
      failed.current.clear()
      setAttempt((value) => value + 1)
    })
  }, [gate])
  const certificate = useCallback(
    (serial: string) => readCertificate(client, api, serial, gate.recent()),
    [api, client, gate],
  )

  useEffect(() => {
    const flight = inFlight.current
    const toOpen = conversations.flatMap((source) => {
      const envelope = source.lastEnvelope
      if (envelope === null) {
        return []
      }
      const key = keyOf(userId, source, envelope)
      return opened.has(key) || flight.has(key) || failed.current.has(key)
        ? []
        : [{ source, envelope, key }]
    })
    if (toOpen.length === 0) {
      return
    }
    toOpen.forEach(({ key }) => flight.add(key))
    void (async () => {
      let keyring
      try {
        keyring = await store.loadKeyring(userId)
      } catch {
        keyring = undefined
      }
      // Échec fermé : sans trousseau, rien ne s'ouvre et tout reste `pending`.
      if (keyring === undefined) {
        toOpen.forEach(({ key }) => flight.delete(key))
        return
      }
      for (const { source, envelope, key } of toOpen) {
        try {
          const entry = await openEntry(
            { store, keyring, contacts, certificate },
            envelope,
            source.id,
          )
          // Seuls les aperçus encore affichés restent en mémoire.
          setOpened((previous) => {
            const next = new Map([...previous].filter(([kept]) => live.current.has(kept)))
            return next.set(key, entry)
          })
        } catch {
          // A10, AUTH-52 : une panne ou un certificat à lire plus tard laisse `pending`, retenté à la prochaine action.
          failed.current.add(key)
          retryLater()
        } finally {
          flight.delete(key)
        }
      }
    })()
  }, [conversations, opened, userId, store, contacts, certificate, retryLater, attempt])

  // KEY-51, ADR 0048 décision 11 : une clé acceptée (ou une nouvelle clé en attente) rejuge les aperçus signés, en
  // lecture seule, comme le fil après une acceptation.
  useEffect(() => {
    if (version === 0) {
      return
    }
    const run = { active: true }
    void (async () => {
      const rejudged = new Map<string, OpenedEntry>()
      for (const [key, entry] of opened) {
        if (entry.signed !== null && entry.key === 'changed') {
          const verdict = await contacts.compare(
            entry.signed.senderId,
            entry.signed.senderKey,
            entry.signed.revoked,
          )
          if (verdict !== entry.key) {
            rejudged.set(key, { ...entry, key: verdict })
          }
        }
      }
      if (run.active && rejudged.size > 0) {
        setOpened(
          (previous) => new Map([...previous, ...rejudged].filter(([kept]) => previous.has(kept))),
        )
      }
    })().catch(() => undefined)
    return () => {
      run.active = false
    }
  }, [version, opened, contacts])

  return useMemo(
    () =>
      new Map(
        conversations.flatMap((source) => {
          const envelope = source.lastEnvelope
          if (envelope === null) {
            return []
          }
          const entry = opened.get(keyOf(userId, source, envelope))
          const view = entry === undefined ? pendingView(envelope) : present([entry], source)[0]
          return [[source.id, view ?? pendingView(envelope)] as const]
        }),
      ),
    [conversations, opened, userId],
  )
}
