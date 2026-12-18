/**
 * Trousseau de l'appareil dans IndexedDB (KEY-40, ADR 0027) : IndexedDB clone les CryptoKey sans les rendre
 * extractables ; un script injecté pourrait s'en servir, mais pas les exfiltrer. Exception (MSG-50, ADR 0060,
 * décisions 6 et 14) : la graine X-Wing n'est qu'une suite d'octets scellée par `seedKey` ; un script injecté peut la
 * faire déchiffrer et l'emporter, puis ouvrir hors ligne les messages de sa sous-clé. Trois magasins : la clé de l'Autorité
 * épinglée (KEY-11, une pour l'appareil), les trousseaux et les certificats, chacun sous l'identifiant de son compte ;
 * depuis la version 2, le registre des contacts (KEY-50, ADR 0043 point 11), qui ne garde que des clés publiques ;
 * depuis la version 4, la dernière tête vérifiée du journal de chaque groupe (GRP-13, ADR 0053) ;
 * depuis la version 5, la dernière tête vérifiée du journal de transparence de chaque compte (KEY-15, ADR 0059).
 * L'épinglage et l'écriture d'un certificat restent internes : seuls leur contrôle (KEY-11) et leur vérification
 * (KEY-06) les appellent (ADR 0027, point 12).
 */
import { type DBSchema, deleteDB, type IDBPDatabase, openDB } from 'idb'
import { toBase64Url } from './base64url'
import type { CertificateFields } from './identity'
import { ED25519_PUBLIC_KEY_BYTES, SERIAL_BYTES } from './protocol'
import {
  createKeyring,
  type Keyring,
  keyringSecrets,
  type SubkeyInfo,
  type SubkeyKey,
} from './keyring'
import { newSeedKey } from './xwing'

const DATABASE = 'seal'
const VERSION = 5
const AUTHORITY_KEY = 'ca'

/** Certificat d'identité tel que reçu, avec la signature de l'Autorité (PROTOCOL.md, section 4.2). */
export type StoredCertificate = CertificateFields & { readonly signature: Uint8Array }

/** Trousseau enregistré : ses données publiques et ses clés non extractables. */
interface StoredKeyring {
  readonly userId: string
  readonly identityPublicKey: Uint8Array<ArrayBuffer>
  readonly subkeys: readonly SubkeyInfo[]
  readonly createdAt: number
  readonly identityKey: CryptoKey
  readonly subkeyKeys: readonly SubkeyKey[]
  readonly vdk: CryptoKey
  /** MSG-50 : clé de graines X-Wing ; absente d'un trousseau enregistré avant X-Wing. */
  readonly seedKey?: CryptoKey
}

/** Clé observée pour un contact : le certificat qui la porte et son IK (KEY-50). */
export interface ObservedKey {
  readonly certSerial: Uint8Array
  readonly ikPublic: Uint8Array
  /**
   * ADR 0049 (décision 3), ADR 0054 (décision 9) : `notBefore` du certificat, en millisecondes Unix ; la clé en attente
   * est celle du certificat le plus récent. Une entrée enregistrée avant la PR 3 du lot 5 le relit à 0.
   */
  readonly notBefore: number
}

/**
 * KEY-50 : entrée du registre d'un contact. `pending` est une nouvelle IK qui attend l'acceptation de l'utilisateur
 * (KEY-51) ; `verifiedAt`, la vérification de l'empreinte (KEY-52, P1), ou `null`.
 */
export interface ContactEntry extends ObservedKey {
  /** ADR 0047 décision 9 : le compte local qui tient ce registre. */
  readonly ownerId: string
  readonly userId: string
  readonly firstSeenAt: number
  readonly verifiedAt: number | null
  readonly pending: (ObservedKey & { readonly seenAt: number }) | null
  /** KEY-34 : les IK acceptées avant l'actuelle ; l'historique qu'elles ont signé reste connu (ADR 0047). */
  readonly formerIkPublics: readonly Uint8Array[]
}

/**
 * GRP-13, ADR 0053 (décision 1) : la dernière opération vérifiée du journal d'un groupe, pour le compte `ownerId`. Un
 * journal relu doit la contenir : un serveur ne remplace pas un journal déjà vérifié.
 */
export interface GroupHead {
  readonly ownerId: string
  readonly conversationId: string
  readonly seq: number
  readonly opHash: string
}

/**
 * KEY-15, ADR 0059 (décision 2) : la dernière tête vérifiée du journal de transparence, pour le compte `ownerId`. Une
 * tête relue doit la prolonger : un serveur ne réécrit pas un journal déjà vérifié.
 */
export interface TransparencyHead {
  readonly ownerId: string
  readonly treeSize: number
  readonly rootHash: Uint8Array<ArrayBuffer>
}

interface SealDatabase extends DBSchema {
  authority: { key: string; value: { readonly publicKey: Uint8Array<ArrayBuffer> } }
  keyrings: { key: string; value: StoredKeyring }
  certificates: {
    key: string
    value: { readonly userId: string; readonly certificate: StoredCertificate }
  }
  contacts: { key: [string, string]; value: ContactEntry }
  groupHeads: { key: [string, string]; value: GroupHead }
  transparencyHeads: { key: string; value: TransparencyHead }
}

export interface KeyStore {
  loadKeyring(userId: string): Promise<Keyring | undefined>
  /** KEY-40 : refuse un trousseau dont une clé serait extractable. */
  saveKeyring(keyring: Keyring): Promise<void>
  loadCertificate(userId: string): Promise<StoredCertificate | undefined>
  /** KEY-11 : la clé épinglée, ou rien avant le premier usage. */
  loadAuthority(): Promise<Uint8Array<ArrayBuffer> | undefined>
  /** KEY-50 : l'entrée du registre de `ownerId` pour ce contact, ou rien avant le premier contact. */
  loadContact(ownerId: string, userId: string): Promise<ContactEntry | undefined>
  /**
   * KEY-50 : lit l'entrée de ce contact et écrit celle que rend `change`, dans une seule transaction : deux onglets
   * qui observent en même temps partent chacun de l'écriture de l'autre. `change` est synchrone. Refuse (TypeError)
   * une entrée d'un autre compte, d'un autre contact ou aux tailles hors du protocole, sans rien écrire.
   */
  updateContact(
    ownerId: string,
    userId: string,
    change: (current: ContactEntry | undefined) => ContactEntry,
  ): Promise<ContactEntry>
  /** ADR 0053 (décision 1) : la dernière tête vérifiée du journal de ce groupe pour `ownerId`, ou rien. */
  loadGroupHead(ownerId: string, conversationId: string): Promise<GroupHead | undefined>
  /** ADR 0053 (décision 1) : retient `head` si elle est plus loin que la tête retenue ; jamais en arrière. */
  advanceGroupHead(head: GroupHead): Promise<void>
  close(): void
}

/**
 * ADR 0053 (décision 11) : un onglet resté sur une version précédente de la base empêche sa montée de version ;
 * l'ouverture échoue au lieu d'attendre sans fin, et l'application montre l'échec des clés (« Réessayer »).
 */
export class KeyStoreBlockedError extends Error {
  override readonly name = 'KeyStoreBlockedError'
}

/** Base de chaque trousseau ouvert par openKeyStore, hors de son interface publique. */
const DATABASES = new WeakMap<KeyStore, IDBPDatabase<SealDatabase>>()

export async function openKeyStore(name: string = DATABASE): Promise<KeyStore> {
  const refusal: { blocked: () => void } = { blocked: () => undefined }
  const opening = openDB<SealDatabase>(name, VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('authority')
        db.createObjectStore('keyrings', { keyPath: 'userId' })
        db.createObjectStore('certificates', { keyPath: 'userId' })
      }
      // ADR 0047 décision 9 : un registre par compte local. Le magasin de la version 2, né sur la branche de la PR 3
      // et jamais publié, est recréé.
      if (oldVersion < 3) {
        if (db.objectStoreNames.contains('contacts')) {
          db.deleteObjectStore('contacts')
        }
        db.createObjectStore('contacts', { keyPath: ['ownerId', 'userId'] })
      }
      if (oldVersion < 4) {
        db.createObjectStore('groupHeads', { keyPath: ['ownerId', 'conversationId'] })
      }
      if (oldVersion < 5) {
        db.createObjectStore('transparencyHeads', { keyPath: 'ownerId' })
      }
    },
    // A10 : un autre onglet monte la base de version ; cette connexion cède au lieu de le bloquer sans fin. Les
    // opérations suivantes de cet onglet échouent alors (A10), et un rechargement le remet à niveau.
    blocking() {
      database.close()
    },
    blocked() {
      refusal.blocked()
    },
  })
  const database = await new Promise<IDBPDatabase<SealDatabase>>((resolve, reject) => {
    let refused = false
    refusal.blocked = () => {
      refused = true
      reject(
        new KeyStoreBlockedError(
          'KEY-40 : la base est retenue par un onglet d’une version précédente',
        ),
      )
    }
    opening.then((opened) => {
      // Ouverte après le refus (l'ancien onglet s'est fermé) : personne ne s'en sert, elle se referme.
      if (refused) {
        opened.close()
      } else {
        resolve(opened)
      }
    }, reject)
  })
  const store: KeyStore = {
    async loadKeyring(userId) {
      const stored = await database.get('keyrings', userId)
      if (stored === undefined) {
        return undefined
      }
      // MSG-50 : un trousseau enregistré avant X-Wing n'a ni graine ni clé de graines ; il en reçoit une neuve.
      if (
        stored.seedKey === undefined &&
        stored.subkeyKeys.some((key) => !(key instanceof CryptoKey))
      ) {
        throw new TypeError('MSG-50 : graine X-Wing sans sa clé de graines')
      }
      return createKeyring(stored, {
        identityKey: stored.identityKey,
        subkeyKeys: stored.subkeyKeys,
        vdk: stored.vdk,
        seedKey: stored.seedKey ?? (await newSeedKey()),
      })
    },
    async saveKeyring(keyring) {
      const secrets = keyringSecrets(keyring)
      const keys = [
        secrets.identityKey,
        secrets.vdk,
        secrets.seedKey,
        ...secrets.subkeyKeys.filter((key) => key instanceof CryptoKey),
      ]
      if (keys.some((key) => key.extractable)) {
        throw new TypeError(
          'KEY-40 : un trousseau ne s’enregistre qu’avec des clés non extractables',
        )
      }
      await database.put('keyrings', {
        userId: keyring.userId,
        identityPublicKey: keyring.identityPublicKey,
        subkeys: keyring.subkeys,
        createdAt: keyring.createdAt,
        ...secrets,
      })
      requestPersistence()
    },
    async loadCertificate(userId) {
      return (await database.get('certificates', userId))?.certificate
    },
    async loadAuthority() {
      const pinned = await database.get('authority', AUTHORITY_KEY)
      return pinned === undefined ? undefined : Uint8Array.from(pinned.publicKey)
    },
    async loadContact(ownerId, userId) {
      const stored = await database.get('contacts', [ownerId, userId])
      return stored === undefined ? undefined : withNotBefore(stored)
    },
    async loadGroupHead(ownerId, conversationId) {
      return database.get('groupHeads', [ownerId, conversationId.toLowerCase()])
    },
    async advanceGroupHead(head) {
      const transaction = database.transaction('groupHeads', 'readwrite')
      const key: [string, string] = [head.ownerId, head.conversationId.toLowerCase()]
      const current = await transaction.store.get(key)
      if (current === undefined || head.seq > current.seq) {
        await transaction.store.put({ ...head, conversationId: key[1] })
      }
      await transaction.done
    },
    async updateContact(ownerId, userId, change) {
      const transaction = database.transaction('contacts', 'readwrite')
      try {
        const stored = await transaction.store.get([ownerId, userId])
        const next = change(stored === undefined ? undefined : withNotBefore(stored))
        if (next.ownerId !== ownerId || next.userId !== userId) {
          throw new TypeError('KEY-50 : entrée rendue pour un autre compte ou un autre contact')
        }
        checkContact(next)
        await transaction.store.put(next)
        await transaction.done
        return next
      } catch (error) {
        // Une transaction déjà finie refuse abort() : l'erreur d'origine reste celle qui remonte (A10).
        try {
          transaction.abort()
        } catch {
          // déjà finie
        }
        await transaction.done.catch(() => undefined)
        throw error
      }
    },
    close: () => {
      database.close()
    },
  }
  DATABASES.set(store, database)
  return store
}

/**
 * KEY-11 : épingle `publicKey` si rien ne l'est, dans une seule transaction, et rend la clé épinglée. Réservé à
 * checkAuthority, qui ne l'appelle qu'avec une clé cohérente (ADR 0027, points 5 et 12).
 */
export async function pinAuthority(
  store: KeyStore,
  publicKey: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const transaction = databaseOf(store).transaction('authority', 'readwrite')
  const pinned = await transaction.store.get(AUTHORITY_KEY)
  const kept = pinned?.publicKey ?? Uint8Array.from(publicKey)
  if (pinned === undefined) {
    await transaction.store.put({ publicKey: kept }, AUTHORITY_KEY)
  }
  await transaction.done
  return Uint8Array.from(kept)
}

/** KEY-15, ADR 0059 : la dernière tête vérifiée du journal de transparence pour `ownerId`, ou rien. */
export async function loadTransparencyHead(
  store: KeyStore,
  ownerId: string,
): Promise<TransparencyHead | undefined> {
  const head = await databaseOf(store).get('transparencyHeads', ownerId)
  return head === undefined ? undefined : { ...head, rootHash: Uint8Array.from(head.rootHash) }
}

/** KEY-15 : issue d'une avance de la tête gardée (ADR 0059, décision 11). */
export type HeadSwap = 'advanced' | 'diverged' | 'moved'

const sameHead = (left: TransparencyHead, right: TransparencyHead) =>
  left.treeSize === right.treeSize &&
  left.rootHash.length === right.rootHash.length &&
  left.rootHash.every((value, index) => value === right.rootHash[index])

/**
 * KEY-15, ADR 0059 (décision 11) : comparaison-échange, dans une seule transaction. Si la tête gardée est encore
 * `expected` (lue au début du contrôle), `next` la remplace : `advanced`. Si un autre onglet a retenu entre-temps la
 * même taille que `next`, même racine : `advanced` sans rien écrire ; autre racine : `diverged`, deux histoires pour
 * une taille. Toute autre tête : `moved`, et le contrôle recommence depuis elle. Réservé à checkTransparency.
 */
export async function swapTransparencyHead(
  store: KeyStore,
  expected: TransparencyHead | undefined,
  next: TransparencyHead,
): Promise<HeadSwap> {
  const transaction = databaseOf(store).transaction('transparencyHeads', 'readwrite')
  const current = await transaction.store.get(next.ownerId)
  let outcome: HeadSwap
  if (
    current === undefined
      ? expected === undefined
      : expected !== undefined && sameHead(current, expected)
  ) {
    await transaction.store.put({ ...next, rootHash: Uint8Array.from(next.rootHash) })
    outcome = 'advanced'
  } else if (current !== undefined && current.treeSize === next.treeSize) {
    outcome = sameHead(current, next) ? 'advanced' : 'diverged'
  } else {
    outcome = 'moved'
  }
  await transaction.done
  return outcome
}

/**
 * CDC 7.5, MSG-24 : le numéro de série, en base64url, du certificat enregistré sur l'appareil, celui de l'IK qui
 * signe ; jamais celui que sert le serveur, qui pourrait appartenir à une identité remplacée ailleurs (KEY-34).
 */
export async function ownCertificateSerial(
  store: KeyStore,
  userId: string,
): Promise<string | undefined> {
  const certificate = await store.loadCertificate(userId)
  return certificate === undefined ? undefined : toBase64Url(certificate.serial)
}

/** KEY-06 : réservé à la vérification du certificat reçu, qui l'appelle après tous ses contrôles. */
export async function saveCertificate(
  store: KeyStore,
  userId: string,
  certificate: StoredCertificate,
): Promise<void> {
  await databaseOf(store).put('certificates', { userId, certificate })
}

const LOWERCASE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function checkKey(key: ObservedKey): void {
  if (key.certSerial.length !== SERIAL_BYTES || key.ikPublic.length !== ED25519_PUBLIC_KEY_BYTES) {
    throw new TypeError('KEY-50 : numéro de série de 16 octets et IK de 32 octets attendus')
  }
  if (!Number.isSafeInteger(key.notBefore) || key.notBefore < 0) {
    throw new TypeError('KEY-51 : date de certificat entière et positive attendue')
  }
}

/** ADR 0054 (décision 9) : une entrée enregistrée sans `notBefore` (avant la PR 3 du lot 5) le relit à 0. */
function withNotBefore(stored: ContactEntry): ContactEntry {
  // La base peut tenir une entrée antérieure au champ : le type déclaré ne le garantit pas.
  const notBefore = (key: { readonly notBefore?: number }) => key.notBefore ?? 0
  return {
    ...stored,
    notBefore: notBefore(stored),
    pending:
      stored.pending === null ? null : { ...stored.pending, notBefore: notBefore(stored.pending) },
  }
}

function checkContact(entry: ContactEntry): void {
  if (!LOWERCASE_UUID.test(entry.userId) || !LOWERCASE_UUID.test(entry.ownerId)) {
    throw new TypeError('KEY-50 : identifiant de contact en minuscules attendu')
  }
  checkKey(entry)
  if (entry.pending !== null) {
    checkKey(entry.pending)
  }
  if (entry.formerIkPublics.some((ik) => ik.length !== ED25519_PUBLIC_KEY_BYTES)) {
    throw new TypeError('KEY-50 : anciennes IK de 32 octets attendues')
  }
}

/**
 * KEY-42, ADR 0054 (décision 1) : supprime toute la base du trousseau `store` (trousseaux, certificats, Autorité
 * épinglée, registre des contacts, têtes des journaux). La connexion de cet onglet se ferme d'abord, celles des autres
 * onglets cèdent (blocking). Une connexion qui ne cède pas est signalée par `onBlocked`, et la suppression se fait à
 * sa fermeture (ADR 0054, décision 19) : l'appelant dit à l'utilisateur de fermer ses autres onglets. Sans effet sur
 * une base déjà supprimée.
 */
export async function eraseKeyStore(
  store: KeyStore,
  onBlocked: () => void = () => undefined,
): Promise<void> {
  const database = databaseOf(store)
  database.close()
  await deleteDB(database.name, { blocked: onBlocked })
}

function databaseOf(store: KeyStore): IDBPDatabase<SealDatabase> {
  const database = DATABASES.get(store)
  if (database === undefined) {
    throw new TypeError('trousseau inconnu : ouvrez-le par openKeyStore')
  }
  return database
}

/** ADR 0012 (Q6) : protège la base de l'éviction ; un refus ne change rien à l'enregistrement. */
function requestPersistence(): void {
  navigator.storage.persist().catch(() => undefined)
}
