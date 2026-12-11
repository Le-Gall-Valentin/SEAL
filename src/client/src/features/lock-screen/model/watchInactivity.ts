import { ACTIVITY_EVENTS } from '@/shared/lib'

/** Ce qui est écouté : la fenêtre, le document, ou une doublure. */
interface Listened {
  addEventListener(type: string, listener: () => void, options?: AddEventListenerOptions): void
  removeEventListener(type: string, listener: () => void, options?: EventListenerOptions): void
}

/** La fenêtre, par accès nommé (ADR 0012). */
const WINDOW: Listened = {
  addEventListener: (type, listener, options) => {
    globalThis.addEventListener(type, listener, options)
  },
  removeEventListener: (type, listener, options) => {
    globalThis.removeEventListener(type, listener, options)
  },
}

interface WatchInactivityOptions {
  readonly delayMs: number
  readonly onIdle: () => void
  /** Où écouter les gestes de l'utilisateur (la fenêtre). */
  readonly events?: Listened
  /** Où écouter le retour sur l'onglet (le document). */
  readonly visibility?: Listened
  readonly now?: () => number
}

/**
 * ACC-05, ADR 0056 (décision 4) : appelle `onIdle` une fois, après `delayMs` sans saisie, clic ni touche. Revenir sur
 * l'onglet n'est pas une action, mais vérifie aussitôt le délai : en arrière-plan, le navigateur ralentit les
 * minuteries. Rend la fonction qui arrête l'écoute.
 */
export function watchInactivity({
  delayMs,
  onIdle,
  events = WINDOW,
  visibility = document,
  now = () => Date.now(),
}: WatchInactivityOptions): () => void {
  let lastAction = now()
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false

  const check = () => {
    // Appelée aussi au retour sur l'onglet : la minuterie en cours est remplacée.
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const left = lastAction + delayMs - now()
    if (left <= 0) {
      stop()
      onIdle()
    } else {
      timer = setTimeout(check, left)
    }
  }
  const acted = () => {
    lastAction = now()
  }
  const options = { capture: true, passive: true }
  const stop = () => {
    if (stopped) {
      return
    }
    stopped = true
    if (timer !== null) {
      clearTimeout(timer)
    }
    for (const type of ACTIVITY_EVENTS) {
      events.removeEventListener(type, acted, options)
    }
    visibility.removeEventListener('visibilitychange', check)
  }

  for (const type of ACTIVITY_EVENTS) {
    events.addEventListener(type, acted, options)
  }
  visibility.addEventListener('visibilitychange', check)
  timer = setTimeout(check, delayMs)
  return stop
}
