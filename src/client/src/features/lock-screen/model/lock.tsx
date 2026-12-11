import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react'
import { useCurrentPreferences } from '@/entities/preferences'
import {
  expectReauthReturn,
  forgetReauthReturn,
  isReauthReturnPending,
  isScreenLocked,
  rememberScreenLock,
} from '@/shared/lib'
import { currentDocumentLoad, type DocumentLoad, staysLocked } from './resumeLock'
import { watchInactivity } from './watchInactivity'

/** ACC-05, ADR 0056 (décision 4) : état du verrou de l'écran. */
export interface Lock {
  readonly locked: boolean
  readonly lock: () => void
  /** À n'appeler qu'après une ré-authentification réussie. */
  readonly unlock: () => void
  /** Départ vers un fournisseur pour se ré-authentifier : son retour réussi lèvera le verrou (décision 10). */
  readonly leaveForProvider: () => void
}

const LockContext = createContext<Lock | null>(null)

interface LockProviderProps {
  readonly children: ReactNode
  /** Adresse et type de navigation du document chargé ; remplaçables dans un test. */
  readonly documentLoad?: () => DocumentLoad
}

/**
 * ACC-05, ADR 0056 (décisions 4 et 10) : verrouille après `lockAfterMinutes` d'inactivité, ou à la demande. Le verrou
 * survit au rechargement de l'onglet (`sessionStorage`) ; seul un `reauth` réussi le lève, ou le retour réussi d'une
 * ré-authentification par fournisseur. Limite assumée : une main sur le navigateur ouvert peut effacer le drapeau.
 */
export function LockProvider({ children, documentLoad = currentDocumentLoad }: LockProviderProps) {
  // Lu une fois, sans effet de bord : StrictMode peut appeler l'initialiseur deux fois. L'adresse est celle du
  // document chargé, pas celle du routeur : seul le chargement dit d'où l'onglet revient.
  const [locked, setLocked] = useState(() =>
    staysLocked({
      stored: isScreenLocked(),
      reauthPending: isReauthReturnPending(),
      ...documentLoad(),
    }),
  )
  const { lockAfterMinutes } = useCurrentPreferences()
  useEffect(() => {
    // Le retour du fournisseur a été examiné au chargement ; un départ suivant le notera à nouveau.
    forgetReauthReturn()
    rememberScreenLock(locked)
  }, [locked])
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
      leaveForProvider: expectReauthReturn,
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
