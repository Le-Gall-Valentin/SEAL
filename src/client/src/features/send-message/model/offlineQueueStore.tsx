import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { RealtimeStatus } from '@/entities/session'
import {
  enqueue,
  failQueued,
  hasWaiting,
  isOffline,
  type QueuedFailure,
  type QueuedMessage,
  settle,
} from './offlineQueue'

/** MSG-10 : la file d'envoi hors ligne du compte, partagée par la coque, le fil et la reprise. */
export interface OfflineQueue {
  readonly items: readonly QueuedMessage[]
  /** ADR 0056 (décision 8) : navigateur hors ligne, ou connexion temps réel tombée. */
  readonly offline: boolean
  /**
   * Maquette Etats : le bandeau « Hors ligne » plutôt que « Reconnexion… », navigateur hors ligne ou message en attente
   * (il reste tant que la file n'est pas vide).
   */
  readonly offlineNotice: boolean
  /** Avance à chaque retour en ligne : une reprise coupée repart à la reconnexion suivante (TRN-15). */
  readonly epoch: number
  readonly enqueue: (conversationId: string, body: string) => void
  readonly settle: (localId: string) => void
  readonly fail: (localId: string, failure: QueuedFailure) => void
}

const ignore = () => undefined

/** Sans fournisseur (écran isolé, test) : toujours en ligne, file vide ; l'envoi part directement, comme avant MSG-10. */
const DIRECT: OfflineQueue = {
  items: [],
  offline: false,
  offlineNotice: false,
  epoch: 0,
  enqueue: ignore,
  settle: ignore,
  fail: ignore,
}

const Context = createContext<OfflineQueue>(DIRECT)

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

const readOnline = () => navigator.onLine

/**
 * MSG-10, ADR 0056 (décision 8) : la file vit en mémoire, dans l'état de la coque, jamais dans IndexedDB ni le stockage
 * du navigateur (KEY-41) ; fermer l'onglet la perd, et `beforeunload` avertit tant qu'un message attend.
 */
export function OfflineQueueProvider({
  connection,
  children,
}: {
  readonly connection: RealtimeStatus
  readonly children: ReactNode
}) {
  const online = useSyncExternalStore(subscribeOnline, readOnline)
  const offline = isOffline(online, connection)
  const [items, setItems] = useState<readonly QueuedMessage[]>([])
  const nextId = useRef(0)
  // Ajusté au rendu (et non par un effet) : chaque retour en ligne ouvre une nouvelle reprise.
  const [seen, setSeen] = useState(offline)
  const [epoch, setEpoch] = useState(0)
  if (seen !== offline) {
    setSeen(offline)
    if (!offline) {
      setEpoch(epoch + 1)
    }
  }
  const waiting = hasWaiting(items)
  useEffect(() => {
    if (!waiting) {
      return
    }
    // CDC MSG-10 : fermer l'onglet perd le message, et l'interface le signale.
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [waiting])
  const add = useCallback((conversationId: string, body: string) => {
    nextId.current += 1
    const localId = `q${String(nextId.current)}`
    setItems((queue) => enqueue(queue, localId, conversationId, body))
  }, [])
  const done = useCallback((localId: string) => {
    setItems((queue) => settle(queue, localId))
  }, [])
  const fail = useCallback((localId: string, failure: QueuedFailure) => {
    setItems((queue) => failQueued(queue, localId, failure))
  }, [])
  const offlineNotice = !online || waiting
  const value = useMemo(
    () => ({ items, offline, offlineNotice, epoch, enqueue: add, settle: done, fail }),
    [items, offline, offlineNotice, epoch, add, done, fail],
  )
  return <Context value={value}>{children}</Context>
}

export function useOfflineQueue(): OfflineQueue {
  return use(Context)
}
