import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react'

/** Distance au bas sous laquelle le lecteur est « en bas » et suit les nouveaux messages. */
const BOTTOM_SLACK_PX = 32
/** Distance au haut sous laquelle la page précédente se lit. */
const TOP_SLACK_PX = 48

interface Ordered {
  readonly serverSeq: number
}

/**
 * CNV-05 : le fil s'ouvre en bas et le suit tant que le lecteur y est ; remonté, il reste en place. Arrivé en haut, la
 * page précédente se lit (ouvrir et faire défiler sont des actions, AUTH-52) et la position est gardée. Un fil trop court
 * pour défiler lit la page précédente de lui-même.
 */
export function useThreadScroll(
  messages: readonly Ordered[],
  hasOlder: boolean,
  loadOlder: () => Promise<void>,
): { readonly ref: RefObject<HTMLDivElement | null>; readonly onScroll: () => void } {
  const ref = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const loading = useRef(false)
  const before = useRef<{ readonly first: number | null; readonly height: number }>({
    first: null,
    height: 0,
  })
  const first = messages[0]?.serverSeq ?? null

  useLayoutEffect(() => {
    const box = ref.current
    if (box === null) {
      return
    }
    const previous = before.current
    if (previous.first !== null && first !== null && first < previous.first) {
      box.scrollTop += box.scrollHeight - previous.height
    } else if (atBottom.current) {
      box.scrollTop = box.scrollHeight
    }
    before.current = { first, height: box.scrollHeight }
  }, [messages, first])

  const older = useCallback(() => {
    if (loading.current || !hasOlder) {
      return
    }
    loading.current = true
    loadOlder()
      .catch(() => undefined)
      .finally(() => {
        loading.current = false
      })
  }, [hasOlder, loadOlder])

  useEffect(() => {
    const box = ref.current
    if (box !== null && box.scrollHeight <= box.clientHeight) {
      older()
    }
  }, [messages, older])

  const onScroll = useCallback(() => {
    const box = ref.current
    if (box === null) {
      return
    }
    atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < BOTTOM_SLACK_PX
    before.current = { ...before.current, height: box.scrollHeight }
    if (box.scrollTop < TOP_SLACK_PX) {
      older()
    }
  }, [older])

  return { ref, onScroll }
}
