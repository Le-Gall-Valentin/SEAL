import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react'
import { useCurrentPreferences } from '@/entities/preferences'
import { watchInactivity } from './watchInactivity'

/** ACC-05, ADR 0056 (décision 4) : état du verrou de l'écran. */
export interface Lock {
  readonly locked: boolean
  readonly lock: () => void
  /** À n'appeler qu'après une ré-authentification réussie. */
  readonly unlock: () => void
}

const LockContext = createContext<Lock | null>(null)

/**
 * ACC-05, ADR 0056 (décision 4) : verrouille après `lockAfterMinutes` sans saisie, clic ni touche, ou à la demande.
 * L'état vit en mémoire : la limite assumée par l'ADR (un regard, pas une main sur le navigateur ouvert).
 */
export function LockProvider({ children }: { readonly children: ReactNode }) {
  const [locked, setLocked] = useState(false)
  const { lockAfterMinutes } = useCurrentPreferences()
  useEffect(() => {
    if (locked) {
      return undefined
    }
    return watchInactivity({
      delayMs: lockAfterMinutes * 60_000,
      onIdle: () => {
        setLocked(true)
      },
    })
  }, [locked, lockAfterMinutes])
  const value = useMemo<Lock>(
    () => ({
      locked,
      lock: () => {
        setLocked(true)
      },
      unlock: () => {
        setLocked(false)
      },
    }),
    [locked],
  )
  return <LockContext value={value}>{children}</LockContext>
}

/** Le verrou de la coque ; hors d'un LockProvider, c'est une erreur de composition. */
export function useLock(): Lock {
  const lock = useContext(LockContext)
  if (lock === null) {
    throw new Error('useLock : LockProvider absent')
  }
  return lock
}
