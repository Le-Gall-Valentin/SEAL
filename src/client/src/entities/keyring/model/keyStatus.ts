import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { compareOwnKeys } from '@/shared/crypto'
import { useState } from 'react'
import { useClock, withLock } from '@/shared/lib'
import { completeKeys, ForeignIdentityError, type KeyOwner, type KeysContext } from './completeKeys'
import { rotateIfDue } from './rotateSubkey'
import { useKeysApi } from './keysApiPort'
import { useKeyStore } from './keyStorePort'

/** ADR 0029, point 3 : verrou des clés, partagé par les onglets ; aucune étape des parcours ne se fait sans lui. */
export const KEYS_LOCK = 'seal-keys'

/**
 * ready : trousseau complet ; setup : première connexion (KEY-02) ; restore : nouvel appareil (KEY-33) ; foreign :
 * certificat d'une autre clé d'identité, l'application se bloque (16.1).
 */
export type KeyStatus = 'ready' | 'setup' | 'restore' | 'foreign'

/**
 * KEY-02, KEY-33 : trousseau et certificat sur l'appareil → ready ; trousseau seul → la publication reprend, puis
 * ready ; rien sur l'appareil → setup sans coffre sur le serveur, restore avec.
 */
export async function keyStatus(context: KeysContext, verifyServed = false): Promise<KeyStatus> {
  const { api, store, owner } = context
  const keyring = await store.loadKeyring(owner.userId)
  if (keyring !== undefined) {
    if ((await store.loadCertificate(owner.userId)) !== undefined) {
      if (!verifyServed) {
        return 'ready'
      }
      // KEY-34, ADR 0036 point 6 : le serveur a refusé le certificat (CERTIFICATE_REVOKED) ; sans certificat courant,
      // ou avec celui d'une autre IK, l'identité de cet appareil a été remplacée ailleurs.
      const served = await api.readOwnKeys(owner.userId)
      if (served === undefined || compareOwnKeys(keyring, served).kind === 'foreign') {
        return 'foreign'
      }
      // ADR 0047 décision 11 : même IK, certificat réémis (ADR 0025, point 4) : il est vérifié puis enregistré par le
      // chemin de KEY-06, et l'appareil reprend l'envoi.
      return completedOrForeign(context)
    }
    return completedOrForeign(context)
  }
  return (await api.readVault()) === undefined ? 'setup' : 'restore'
}

/** KEY-06 : publie ce qui manque et enregistre le certificat servi, vérifié ; une autre IK donne `foreign`. */
async function completedOrForeign(context: KeysContext): Promise<KeyStatus> {
  try {
    await completeKeys(context)
    return 'ready'
  } catch (error) {
    if (error instanceof ForeignIdentityError) {
      return 'foreign'
    }
    throw error
  }
}

export interface KeyStatusState {
  /** Statut connu ; undefined tant que la première lecture, ou une relecture demandée, n'a pas abouti. */
  readonly status: KeyStatus | undefined
  /** La lecture a échoué sans statut connu (A10) ; une relecture en arrière-plan ratée garde le statut. */
  readonly failed: boolean
  /** Un autre onglet tient le verrou des clés, et la lecture l'attend (ADR 0029, point 13). */
  readonly waiting: boolean
  /** Relecture demandée (fin du dialogue, restauration, « Réessayer ») : repart de zéro (ADR 0029, point 10). */
  readonly reread: () => void
}

function recheckKey(userId: string) {
  return ['keyring', userId, 'recheck'] as const
}

/**
 * KEY-34, ADR 0036 point 6 : après un refus `CERTIFICATE_REVOKED`, chaque lecture du statut de la session compare le
 * certificat enregistré à celui que sert le serveur ; un autre mène à `foreign`, donc à IdentityChangedPage.
 */
export function recheckKeys(client: QueryClient, userId: string): Promise<void> {
  // Sans observateur, une donnée du cache serait ramassée : le marqueur vit jusqu'à la fin de session (endSession).
  client.setQueryDefaults(recheckKey(userId), { gcTime: Number.POSITIVE_INFINITY })
  client.setQueryData(recheckKey(userId), true)
  return client.resetQueries({ queryKey: ['keyring', userId], exact: true })
}

/** Statut relu à chaque entrée dans la zone du compte, sous le verrou des clés ; rien n'est gardé en cache. */
export function useKeyStatus(owner: KeyOwner): KeyStatusState {
  const api = useKeysApi()
  const store = useKeyStore()
  const clock = useClock()
  const client = useQueryClient()
  const [waiting, setWaiting] = useState(false)
  const queryKey = ['keyring', owner.userId]
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        return await withLock(
          KEYS_LOCK,
          // Le marqueur reste pour la session : une lecture annulée ne peut pas l'emporter avant la suivante.
          () =>
            keyStatus(
              { api, store, owner, clock },
              client.getQueryData<boolean>(recheckKey(owner.userId)) === true,
            ),
          () => {
            setWaiting(true)
          },
        )
      } finally {
        setWaiting(false)
      }
    },
    gcTime: 0,
    retry: false,
  })
  // KEY-21, ADR 0054 (décision 10) : une fois les clés prêtes, la rotation part en arrière-plan, sous le verrou des
  // clés ; elle ne retarde pas l'entrée. Un échec ne change pas le statut : l'ancienne sous-clé reste valable 15 jours,
  // et la rotation reprend à la prochaine entrée.
  useQuery({
    queryKey: ['keyring', owner.userId, 'rotation'],
    queryFn: () =>
      withLock(KEYS_LOCK, () => rotateIfDue({ api, store, owner, clock }, clock.now())),
    enabled: query.data === 'ready',
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  })
  return {
    status: query.data,
    failed: query.isError && query.data === undefined,
    waiting,
    reread: () => {
      void client.resetQueries({ queryKey, exact: true })
    },
  }
}
