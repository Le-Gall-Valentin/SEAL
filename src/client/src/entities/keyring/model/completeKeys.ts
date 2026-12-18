import {
  addSubkey,
  bindSubkey,
  compareOwnKeys,
  isServed,
  KEM,
  type Keyring,
  type KeyStore,
  neverPublished,
  proveIdentity,
  redateSubkey,
  reopenVault,
  storeOwnCertificate,
  type SubkeyInfo,
  VaultOpenError,
  vaultFromWire,
  vaultToWire,
  verifyOwnCertificate,
  XWING_KEM,
} from '@/shared/crypto'
import { ApiError, type Clock } from '@/shared/lib'
import type { IKeysApi, OwnKeysView } from '../api/IKeysApi'
import { saveVaultOnce } from './saveVault'

/** Titulaire des clés : le compte de la session (KEY-06 compare le certificat à lui). */
export interface KeyOwner {
  readonly userId: string
  readonly username: string
}

export interface KeysContext {
  readonly api: IKeysApi
  readonly store: KeyStore
  readonly owner: KeyOwner
  readonly clock: Clock
}

/** ADR 0029, point 3 : publiée à moins de 4 minutes de sa création, une sous-clé reste dans les 5 du serveur. */
const FRESH_SUBKEY_MS = 4 * 60_000

/** KEY-33, 16.1 : le serveur présente un certificat d'une autre clé d'identité que celle de l'appareil. */
export class ForeignIdentityError extends Error {
  override readonly name = 'ForeignIdentityError'

  constructor() {
    super('certificat d’une autre clé d’identité')
  }
}

/** PROTOCOL.md 5.5 : une sous-clé publiée manque au trousseau comme au coffre servi (coffre rejoué ou périmé). */
export class StaleVaultError extends Error {
  override readonly name: string = 'StaleVaultError'

  constructor(options?: ErrorOptions) {
    super('coffre périmé', options)
  }
}

/**
 * KEY-35, ADR 0054 (décision 16) : la VDK de l'appareil ne déchiffre plus le coffre servi ; la clé de récupération a
 * changé ailleurs. Seul ce refus mène au statut `stale` ; un coffre qui se déchiffre mais perd une sous-clé est rejoué.
 */
export class OutdatedVdkError extends StaleVaultError {
  override readonly name = 'OutdatedVdkError'
}

/** Refus d'un coffre servi : `blob` (VDK périmée) donne OutdatedVdkError, tout autre étage StaleVaultError (rejeu). */
export function vaultRefusal(error: unknown): unknown {
  if (!(error instanceof VaultOpenError)) {
    return error
  }
  return error.reason === 'blob'
    ? new OutdatedVdkError({ cause: error })
    : new StaleVaultError({ cause: error })
}

/**
 * KEY-02, KEY-05, KEY-06, ADR 0029 (point 3) : complète la publication du trousseau enregistré sur l'appareil, d'où
 * qu'elle se soit arrêtée. Identité publiée si le serveur n'a pas de certificat ; certificat vérifié ; sous-clé publiée
 * si aucune du trousseau ne l'est, en version suivante du coffre si la plus récente a vieilli ; certificat enregistré en
 * dernier, qui marque la fin du parcours. Chaque étape relit l'état du serveur : rejouer est sans effet. L'appelant
 * tient le verrou des clés (withLock), que cette fonction ne redemande pas.
 */
export async function completeKeys(context: KeysContext): Promise<void> {
  const { store, owner, clock } = context
  let keyring = await store.loadKeyring(owner.userId)
  if (keyring === undefined) {
    throw new TypeError('KEY-02 : aucun trousseau à compléter sur cet appareil')
  }
  const served = await servedKeys(context, keyring)
  let comparison = compareOwnKeys(keyring, served)
  if (comparison.kind === 'foreign') {
    throw new ForeignIdentityError()
  }
  if (comparison.kind === 'stale') {
    keyring = await refreshed(context, keyring, served)
    comparison = compareOwnKeys(keyring, served)
  }
  const expected = { ...owner, ikPublic: keyring.identityPublicKey }
  await verifyOwnCertificate(store, served.certificate, expected, clock.now())
  // MSG-50, ADR 0060 (décisions 3 et 10) : la publication est complète quand une sous-clé X-Wing l'est.
  if (comparison.kind === 'match' && !served.subkeys.some((subkey) => subkey.kem === XWING_KEM)) {
    await publishTransitionSubkey(context, keyring, served)
    await publishSubkey(context, keyring, served)
  }
  await storeOwnCertificate(store, served.certificate, expected, clock.now())
}

/** KEY-03, KEY-12 : les clés publiées ; l'identité l'est d'abord si le serveur n'a aucun certificat courant. */
async function servedKeys({ api, owner }: KeysContext, keyring: Keyring): Promise<OwnKeysView> {
  const served = await api.readOwnKeys(owner.userId)
  if (served !== undefined) {
    return served
  }
  try {
    const certificate = await api.publishIdentity(
      await proveIdentity(keyring, await api.createChallenge()),
    )
    return { certificate, subkeys: [] }
  } catch (error) {
    // ADR 0025, point 4 : 403 quand un certificat valide existe déjà, publié par une requête dont la réponse s'est
    // perdue ou par un autre onglet : il se relit.
    if (error instanceof ApiError && error.status === 403) {
      const published = await api.readOwnKeys(owner.userId)
      if (published !== undefined) {
        return published
      }
    }
    throw error
  }
}

/**
 * PROTOCOL.md 5.5 : une sous-clé publiée manque au trousseau ; le coffre servi, rouvert par la VDK, doit l'avoir.
 * Interne à la tranche : la rotation (KEY-21) s'en sert aussi.
 */
export async function refreshed(
  { api, store }: KeysContext,
  keyring: Keyring,
  served: OwnKeysView,
): Promise<Keyring> {
  const reopened = await reopenedFromServer(api, keyring)
  if (compareOwnKeys(reopened, served).kind !== 'match') {
    throw new StaleVaultError()
  }
  await store.saveKeyring(reopened)
  return reopened
}

/**
 * KEY-05, KEY-32, MSG-50 : publie la sous-clé X-Wing la plus récente si elle a moins de 4 minutes ; un appareil ne
 * publie plus que des sous-clés X-Wing (ADR 0060, décision 3). Sinon, elle est d'abord écrite dans une version
 * suivante du coffre (ADR 0025, point 15) : redatée si elle n'a jamais été publiée, pour que des reprises qui échouent
 * ne fassent pas grossir le coffre, ou remplacée par une neuve, ajoutée (ADR 0029, point 11). Une sous-clé X25519 n'est
 * jamais redatée. Interne à la tranche : la rotation (KEY-21) publie par le même chemin.
 */
export async function publishSubkey(
  { api, store, clock }: KeysContext,
  keyring: Keyring,
  served: OwnKeysView,
): Promise<void> {
  const now = clock.now()
  let current = keyring
  let subkey = newest(current.subkeys, XWING_KEM)
  if (subkey === undefined || Math.abs(now - subkey.createdAt) > FRESH_SUBKEY_MS) {
    const wire = await api.readVault()
    if (wire === undefined) {
      throw new StaleVaultError()
    }
    const vault = vaultFromWire(wire)
    const grown = await mapVaultErrors(
      subkey !== undefined && neverPublished(served, now)(subkey)
        ? redateSubkey(current, vault, subkey.ekId, now)
        : addSubkey(current, vault, now),
    )
    await saveVaultOnce(api, vaultToWire(grown.vault))
    await store.saveKeyring(grown.keyring)
    current = grown.keyring
    subkey = newest(current.subkeys, XWING_KEM)
  }
  if (subkey === undefined) {
    throw new StaleVaultError()
  }
  await api.publishSubkey(await bindSubkey(current, served.certificate.serial, subkey.ekId))
}

/**
 * MSG-50, ADR 0060 (décision 10) : avant la première sous-clé X-Wing, la sous-clé X25519 de transition d'un trousseau
 * neuf, pour les membres pas encore passés à X-Wing. Publiée la première, elle n'est pas perdue si la publication de
 * la X-Wing échoue : la reprise ne publie plus que celle-ci. Seulement si elle a moins de 4 minutes et n'est pas déjà
 * servie : elle n'est jamais redatée ni renouvelée, et expire seule.
 */
async function publishTransitionSubkey(
  { api, clock }: KeysContext,
  keyring: Keyring,
  served: OwnKeysView,
): Promise<void> {
  const subkey = newest(keyring.subkeys, KEM)
  if (
    subkey !== undefined &&
    Math.abs(clock.now() - subkey.createdAt) <= FRESH_SUBKEY_MS &&
    !isServed(served, subkey.ekId)
  ) {
    await api.publishSubkey(await bindSubkey(keyring, served.certificate.serial, subkey.ekId))
  }
}

async function reopenedFromServer(api: IKeysApi, keyring: Keyring): Promise<Keyring> {
  const wire = await api.readVault()
  if (wire === undefined) {
    throw new StaleVaultError()
  }
  return mapVaultErrors(reopenVault(keyring, vaultFromWire(wire)))
}

/** Un coffre servi illisible, ou qui perdrait une sous-clé de l'appareil, est un coffre périmé ou rejoué. */
async function mapVaultErrors<T>(pending: Promise<T>): Promise<T> {
  try {
    return await pending
  } catch (error) {
    throw vaultRefusal(error)
  }
}

/** La sous-clé la plus récente de ce KEM. */
function newest(subkeys: readonly SubkeyInfo[], kem: SubkeyInfo['kem']): SubkeyInfo | undefined {
  return subkeys.reduce<SubkeyInfo | undefined>(
    (latest, subkey) =>
      subkey.kem === kem && (latest === undefined || subkey.createdAt > latest.createdAt)
        ? subkey
        : latest,
    undefined,
  )
}
