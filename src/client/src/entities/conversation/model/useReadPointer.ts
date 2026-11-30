import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useClock, useMountedActivityGate } from '@/shared/lib'
import type { Conversation } from '../api/IConversationsApi'
import { useReadPointerApi } from './readPointerPort'
import { CONVERSATIONS_KEY, conversationKey } from './useConversations'

/** ADR 0048 (décision 5) : au plus une écriture du pointeur par seconde. */
export const READ_POINTER_INTERVAL_MS = 1_000
/** A10 : une écriture en échec se retente au plus trois fois de suite, sous la garde d'activité. */
const MAX_RETRIES = 3

/** Ce que le pointeur lit de la conversation ouverte. */
export interface ReadTarget {
  readonly id: string
  readonly unreadCount: number
  readonly lastEnvelope: { readonly serverSeq: number } | null
}

function read(conversation: Conversation, upToServerSeq: number): Conversation {
  // Un message arrivé après la position écrite reste non lu.
  return (conversation.lastEnvelope?.serverSeq ?? 0) <= upToServerSeq
    ? { ...conversation, unreadCount: 0 }
    : conversation
}

/** CNV-08 : après l'écriture du pointeur, la conversation n'a plus de non-lus jusqu'à cette position. */
function markReadLocally(client: QueryClient, id: string, upToServerSeq: number): void {
  client.setQueryData<Conversation[]>(CONVERSATIONS_KEY, (list) =>
    list?.map((conversation) =>
      conversation.id === id ? read(conversation, upToServerSeq) : conversation,
    ),
  )
  client.setQueryData<Conversation>(conversationKey(id), (conversation) =>
    conversation === undefined ? conversation : read(conversation, upToServerSeq),
  )
}

/**
 * CNV-08 (P0, pointeur seul), ADR 0048 (décision 5) : la conversation ouverte avance son pointeur jusqu'au dernier
 * message jugé (`upToServerSeq`) tant qu'elle a des non-lus, si l'utilisateur a agi depuis moins d'une minute, onglet
 * visible ; sinon à sa prochaine action (AUTH-52 : écrire le pointeur prolonge la session). Au plus une écriture par
 * seconde, la dernière position gagne, jamais en arrière.
 */
export function useReadPointer(
  conversation: ReadTarget | null,
  upToServerSeq: number | null,
): void {
  const api = useReadPointerApi()
  const client = useQueryClient()
  const clock = useClock()
  const gate = useMountedActivityGate()
  const sent = useRef(new Map<string, number>())
  const lastAt = useRef(Number.NEGATIVE_INFINITY)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const failures = useRef(0)
  const target = useRef<{ readonly id: string; readonly upTo: number } | null>(null)
  const id = conversation?.id ?? null
  const unread = conversation?.unreadCount ?? 0

  useEffect(() => {
    if (id === null || upToServerSeq === null || unread === 0) {
      target.current = null
      return
    }
    if (upToServerSeq <= (sent.current.get(id) ?? 0)) {
      return
    }
    target.current = { id, upTo: upToServerSeq }
    failures.current = 0
    const post = (): void => {
      const wanted = target.current
      if (wanted === null || wanted.upTo <= (sent.current.get(wanted.id) ?? 0)) {
        return
      }
      const wait = lastAt.current + READ_POINTER_INTERVAL_MS - clock.now()
      if (wait > 0) {
        timer.current ??= setTimeout(() => {
          timer.current = null
          gate.run('read-pointer', post)
        }, wait)
        return
      }
      const previous = sent.current.get(wanted.id)
      lastAt.current = clock.now()
      sent.current.set(wanted.id, wanted.upTo)
      api.markRead(wanted.id, wanted.upTo).then(
        () => {
          failures.current = 0
          markReadLocally(client, wanted.id, wanted.upTo)
        },
        () => {
          // A10 : un échec se retente sans reculer ce qui a déjà été écrit, au plus trois fois de suite, une par
          // seconde et sous la garde d'activité ; ensuite, au prochain changement.
          if (sent.current.get(wanted.id) === wanted.upTo) {
            if (previous === undefined) {
              sent.current.delete(wanted.id)
            } else {
              sent.current.set(wanted.id, previous)
            }
          }
          failures.current += 1
          if (failures.current <= MAX_RETRIES) {
            gate.run('read-pointer', post)
          }
        },
      )
    }
    gate.run('read-pointer', post)
  }, [id, upToServerSeq, unread, api, client, clock, gate])

  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current)
      }
    },
    [],
  )
}
