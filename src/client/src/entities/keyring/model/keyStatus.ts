import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { compareOwnKeys } from '@/shared/crypto'
import { useState } from 'react'
import { useClock, withLock } from '@/shared/lib'
import {
  completeKeys,
  ForeignIdentityError,
  type KeyOwner,
  type KeysContext,
  OutdatedVdkError,
} from './completeKeys'
import { rotateIfDue } from './rotateSubkey'
import { useKeysApi } from './keysApiPort'
import { useKeyStore } from './keyStorePort'

/** ADR 0029, point 3 : verrou des clés, partagé par les onglets ; aucune étape des parcours ne se fait sans lui. */
export const KEYS_LOCK = 'seal-keys'

/**
 * ready : trousseau complet ; setup : première connexion (KEY-02) ; restore : nouvel appareil (KEY-33) ; stale : la VDK
 * de l'appareil n'ouvre plus le coffre servi, la clé de récupération a changé ailleurs (KEY-35, ADR 0054 décision 11) ;
 * foreign : certificat d'une autre clé d'identité, l'application se bloque (16.1).
 */
export type KeyStatus = 'ready' | 'setup' | 'restore' | 'stale' | 'foreign'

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
        // KEY-21, ADR 0054 (décision 12) : sans sous-clé encore valide, personne ne peut écrire à l'appareil ; la
        // rotation passe avant l'entrée. Sinon elle part en arrière-plan (useKeyStatus).
        return hasLiveSubkey(keyring.subkeys, context.clock.now()) ? 'ready' : rotated(context)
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

function hasLiveSubkey(subkeys: readonly { readonly expiresAt: number }[], now: number): boolean {
  return subkeys.some((subkey) => subkey.expiresAt > now)
}

/**
 * KEY-21 : rotation sous le verrou déjà tenu ; un coffre que la VDK de l'appareil ne déchiffre plus donne `stale` (ADR
 * 0054, décisions 11 et 16), une autre IK `foreign` ; un coffre rejoué est une panne comme une autre.
 */
async function rotated(context: KeysContext): Promise<KeyStatus> {
  try {
    await rotateIfDue(context, context.clock.now())
    return 'ready'
  } catch (error) {
    if (error instanceof OutdatedVdkError) {
      return 'stale'
    }
    if (error instanceof ForeignIdentityError) {
      return 'foreign'
    }
    throw error
  }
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

/** ADR 0054 (décision 12) : essais de la rotation en arrière-plan après un premier échec (délai croissant). */
const ROTATION_RETRIES = 3

function recheckKey(userId: string) {
  return ['keyring', userId, 'recheck'] as const
}

function staleKey(userId: string) {
  return ['keyring', userId, 'stale'] as const
}

function rotationKey(userId: string) {
  return ['keyring', userId, 'rotation'] as const
}

/**
 * KEY-35, ADR 0054 (décision 17) : la VDK de l'appareil n'ouvre plus le coffre servi. Le statut passe à `stale` et le
 * reste pour la session, retour du focus compris, jusqu'à la relecture qui suit la restauration (`reread`).
 */
export function markKeysStale(client: QueryClient, userId: string): void {
  // Sans observateur, une donnée du cache serait ramassée : le marqueur vit jusqu'à la fin de session (endSession).
  client.setQueryDefaults(staleKey(userId), { gcTime: Number.POSITIVE_INFINITY })
  client.setQueryData(staleKey(userId), true)
  client.setQueryData<KeyStatus>(['keyring', userId], 'stale')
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
          // Les marqueurs restent pour la session : une lecture annulée ne peut pas l'emporter avant la suivante.
          () =>
            client.getQueryData<boolean>(staleKey(owner.userId)) === true
              ? Promise.resolve<KeyStatus>('stale')
              : keyStatus(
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
  // KEY-21, ADR 0054 (décisions 10 à 12) : une fois les clés prêtes, la rotation part en arrière-plan, sous le verrou
  // des clés ; une sous-clé valide reste, elle ne retarde donc pas l'entrée. Un échec est réessayé, avec un délai
  // croissant puis à la reconnexion ; un coffre que la VDK de l'appareil ne rouvre plus fait passer le statut à
  // `stale`, qui mène à la restauration par la nouvelle clé de récupération.
  useQuery({
    queryKey: rotationKey(owner.userId),
    queryFn: () =>
      withLock(KEYS_LOCK, async () => {
        const status = await rotated({ api, store, owner, clock })
        if (status === 'stale') {
          markKeysStale(client, owner.userId)
        } else if (status !== 'ready') {
          client.setQueryData<KeyStatus>(queryKey, status)
        }
        return status
      }),
    enabled: query.data === 'ready',
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    retry: ROTATION_RETRIES,
  })
  return {
    status: query.data,
    failed: query.isError && query.data === undefined,
    waiting,
    reread: () => {
      // ADR 0054 (décision 17) : après la restauration, le statut se relit et la rotation repart.
      client.removeQueries({ queryKey: staleKey(owner.userId), exact: true })
      void client.resetQueries({ queryKey: rotationKey(owner.userId), exact: true })
      void client.resetQueries({ queryKey, exact: true })
    },
  }
}
