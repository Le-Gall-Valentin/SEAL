/** Ce sur quoi écouter un événement : la fenêtre, le document, ou un double dans un test. */
export interface Listened {
  addEventListener(type: string, listener: () => void, options?: AddEventListenerOptions): void
  removeEventListener(type: string, listener: () => void, options?: EventListenerOptions): void
}

/** La fenêtre, par accès nommé à l'objet global (ADR 0012). */
export const WINDOW_EVENTS: Listened = {
  addEventListener: (type, listener, options) => {
    globalThis.addEventListener(type, listener, options)
  },
  removeEventListener: (type, listener, options) => {
    globalThis.removeEventListener(type, listener, options)
  },
}
