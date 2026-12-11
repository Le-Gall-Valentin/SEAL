import { type QueryClient, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useClock } from '@/shared/lib'

/** CNV-09, ADR 0056 (décision 7) : la bulle « X écrit » s'efface 6 secondes après la dernière trame de X. */
export const TYPING_SHOWN_MS = 6_000
/** CNV-09, ADR 0056 (décision 7) : trois bulles au plus dans un groupe. */
export const MAX_TYPISTS = 3

/** Un membre qui écrit, montré jusqu'à `until` (millisecondes). */
export interface Typist {
  readonly userId: string
  readonly until: number
}

const NO_TYPISTS: readonly Typist[] = []

function typingKey(conversationId: string) {
  return ['typing', conversationId.toLowerCase()] as const
}

/** CNV-09 : la trame de `userId` reçue à `now` ; il garde sa place, son échéance repart. */
export function withTypist(
  list: readonly Typist[],
  userId: string,
  now: number,
): readonly Typist[] {
  const until = now + TYPING_SHOWN_MS
  return list.some((typist) => typist.userId === userId)
    ? list.map((typist) => (typist.userId === userId ? { userId, until } : typist))
    : [...list, { userId, until }]
}

/** CNV-09 : un message de `userId` efface sa bulle. */
export function withoutTypist(list: readonly Typist[], userId: string): readonly Typist[] {
  return list.some((typist) => typist.userId === userId)
    ? list.filter((typist) => typist.userId !== userId)
    : list
}

/** CNV-09 : ceux qui écrivent encore à `now`, les trois derniers arrivés au plus. */
export function typistsAt(list: readonly Typist[], now: number): readonly string[] {
  return list
    .filter((typist) => typist.until > now)
    .slice(-MAX_TYPISTS)
    .map((typist) => typist.userId)
}

/** CNV-09 : range une trame `typing` relayée par le serveur ; rien n'est lu ni stocké ailleurs qu'en mémoire. */
export function recordTyping(
  client: QueryClient,
  conversationId: string,
  userId: string,
  now: number,
): void {
  client.setQueryData<readonly Typist[]>(typingKey(conversationId), (list) =>
    withTypist(
      (list ?? NO_TYPISTS).filter((typist) => typist.until > now),
      userId,
      now,
    ),
  )
}

/** CNV-09 : le message de `userId` est arrivé ; sa bulle part. */
export function clearTyping(client: QueryClient, conversationId: string, userId: string): void {
  const key = typingKey(conversationId)
  const list = client.getQueryData<readonly Typist[]>(key)
  if (list !== undefined) {
    client.setQueryData(key, withoutTypist(list, userId))
  }
}

/** CNV-09 : les membres qui écrivent dans la conversation ; la liste se relit d'elle-même à chaque échéance. */
export function useTypists(conversationId: string): readonly string[] {
  const clock = useClock()
  const { data } = useQuery({
    queryKey: typingKey(conversationId),
    // Jamais lue au serveur : seules les trames la remplissent.
    queryFn: () => NO_TYPISTS,
    enabled: false,
    staleTime: Number.POSITIVE_INFINITY,
  })
  const list = data ?? NO_TYPISTS
  const [tick, setTick] = useState(0)
  const now = clock.now()
  const shown = typistsAt(list, now)
  const next = Math.min(
    ...list.filter((typist) => typist.until > now).map((typist) => typist.until),
  )
  useEffect(() => {
    if (!Number.isFinite(next)) {
      return
    }
    const timer = setTimeout(
      () => {
        setTick((tick) => tick + 1)
      },
      Math.max(0, next - clock.now()),
    )
    return () => {
      clearTimeout(timer)
    }
    // Le compteur relance l'attente si le minuteur part un peu tôt.
  }, [next, clock, tick])
  return shown
}
