import { type RefCallback, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMountedActivityGate } from '@/shared/lib'

/** Distance au bas sous laquelle le lecteur est « en bas » et suit les nouveaux messages. */
const BOTTOM_SLACK_PX = 32
/** Distance au haut sous laquelle la page précédente se lit. */
const TOP_SLACK_PX = 48

interface Ordered {
  readonly serverSeq: number
  readonly senderId: string | null
}

interface ThreadScroll {
  /** Rappel de ref : la boîte du fil n'existe qu'une fois le fil chargé (après le squelette). */
  readonly ref: RefCallback<HTMLDivElement>
  readonly onScroll: () => void
  /** WCAG 4.1.3 : une page ancienne est en lecture ; le journal ne l'annonce pas message par message. */
  readonly loadingOlder: boolean
}

/**
 * CNV-05 : le fil s'ouvre en bas et le suit tant que le lecteur y est, même quand la zone rétrécit ; son propre message
 * y ramène. Remonté, le lecteur reste en place. Arrivé en haut, ou si le fil est trop court pour défiler, la page
 * précédente se lit sous la garde d'activité (AUTH-52) et la position est gardée.
 */
export function useThreadScroll(
  messages: readonly Ordered[],
  hasOlder: boolean,
  loadOlder: () => Promise<void>,
  me: string,
): ThreadScroll {
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const ref = useCallback((node: HTMLDivElement | null) => {
    boxRef.current = node
    setBox(node)
  }, [])
  // Dernier message à soi déjà ramené en bas : arrivé en attente puis vérifié, il garde son serverSeq.
  const bottomedOwn = useRef<number | null>(null)
  const gate = useMountedActivityGate()
  const atBottom = useRef(true)
  const loading = useRef(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const before = useRef<{
    readonly first: number | null
    readonly last: number | null
    readonly height: number
  }>({ first: null, last: null, height: 0 })
  const first = messages[0]?.serverSeq ?? null
  const lastMessage = messages.at(-1)
  const last = lastMessage?.serverSeq ?? null
  const ownLast = lastMessage?.senderId?.toLowerCase() === me.toLowerCase()

  useLayoutEffect(() => {
    const current = boxRef.current
    if (current === null) {
      return
    }
    const previous = before.current
    if (previous.first !== null && first !== null && first < previous.first) {
      current.scrollTop += current.scrollHeight - previous.height
    } else if (atBottom.current || (ownLast && last !== bottomedOwn.current)) {
      current.scrollTop = current.scrollHeight
      atBottom.current = true
    }
    if (ownLast) {
      bottomedOwn.current = last
    }
    before.current = { first, last, height: current.scrollHeight }
  }, [messages, first, last, ownLast])

  // La zone rétrécit (alerte, champ qui grandit, fenêtre) : en bas, le fil y reste.
  useEffect(() => {
    if (box === null) {
      return undefined
    }
    const observer = new ResizeObserver(() => {
      if (atBottom.current) {
        box.scrollTop = box.scrollHeight
      }
    })
    observer.observe(box)
    return () => {
      observer.disconnect()
    }
  }, [box])

  const latest = useRef({ hasOlder, loadOlder })
  useEffect(() => {
    latest.current = { hasOlder, loadOlder }
  }, [hasOlder, loadOlder])

  const older = useCallback(() => {
    gate.run('older', () => {
      const { hasOlder: more, loadOlder: load } = latest.current
      if (loading.current || !more) {
        return
      }
      loading.current = true
      setLoadingOlder(true)
      load()
        .catch(() => undefined)
        .finally(() => {
          loading.current = false
          setLoadingOlder(false)
        })
    })
  }, [gate])

  useEffect(() => {
    const current = boxRef.current
    if (hasOlder && current !== null && current.scrollHeight <= current.clientHeight) {
      older()
    }
  }, [messages, hasOlder, older, box])

  const onScroll = useCallback(() => {
    const current = boxRef.current
    if (current === null) {
      return
    }
    atBottom.current =
      current.scrollHeight - current.scrollTop - current.clientHeight < BOTTOM_SLACK_PX
    before.current = { ...before.current, height: current.scrollHeight }
    if (current.scrollTop < TOP_SLACK_PX) {
      older()
    }
  }, [older])

  return { ref, onScroll, loadingOlder }
}
