/**
 * Trousseau du client (CDC, sections 6.4 et 6.5 ; PROTOCOL.md, section 5.2 ; KEY-40, ADR 0027). IK et les sous-clés
 * X25519 ne sont extractables que le temps de construire le coffre : la génération les exporte en PKCS#8, scelle le
 * coffre, puis les réimporte non extractables et remet les tampons à zéro. Une sous-clé X-Wing est une graine de
 * 32 octets, gardée scellée sous `seedKey` (MSG-50, ADR 0060, décision 6). À l'ouverture, le trousseau est relu strictement et ses clés
 * importées non extractables ; leurs clés publiques se relisent dans le JWK de la clé importée en mémoire (limite
 * assumée, ADR 0027, point 14). Hors de shared/crypto, un trousseau n'est qu'une poignée de données publiques : ses
 * clés privées et la VDK restent dans le segment (ADR 0027, point 12).
 */
import { z } from 'zod'
import { fromBase64Url, toBase64Url } from './base64url'
import { equalBytes } from './bytes'
import type { CekRecipient } from './hpke'
import { KEM, type Kem, XWING_KEM } from './identity'
import { EK_ID_BYTES, SUBKEY_VALIDITY_MS, VDK_BYTES, XWING_SEED_BYTES } from './protocol'
import { type RecoveryKey } from './recovery'
import {
  decryptBlob,
  openVaultBytes,
  sealNextVersion,
  sealVault,
  type VaultPayload,
  VaultOpenError,
} from './vault'
import { generateX25519 } from './webcrypto'
import { newSeed, newSeedKey, type SealedSeed, sealSeed, withSeed, xwingPublicKey } from './xwing'

/** PROTOCOL.md 5.2 : version 2 depuis X-Wing (MSG-50, ADR 0060) ; la version 1, toute en X25519, se relit encore. */
const FORMAT_VERSION = 2

/** Sous-clé de chiffrement, côté public (KEY-05). */
export interface SubkeyInfo {
  readonly ekId: Uint8Array<ArrayBuffer>
  readonly kem: Kem
  readonly publicKey: Uint8Array<ArrayBuffer>
  readonly createdAt: number
  readonly expiresAt: number
}

/** Trousseau, tel que le voient les tranches : rien que des données publiques. */
export interface Keyring {
  readonly userId: string
  readonly identityPublicKey: Uint8Array<ArrayBuffer>
  readonly subkeys: readonly SubkeyInfo[]
  readonly createdAt: number
}

/**
 * Secret d'une sous-clé : sa clé privée X25519 non extractable, ou sa graine X-Wing scellée sous `seedKey` (MSG-50,
 * ADR 0060, décision 6).
 */
export type SubkeyKey = CryptoKey | SealedSeed

/** Clés privées non extractables (KEY-40), internes à shared/crypto ; une par sous-clé, dans le même ordre. */
export interface KeyringSecrets {
  readonly identityKey: CryptoKey
  readonly subkeyKeys: readonly SubkeyKey[]
  readonly vdk: CryptoKey
  /** AES-256-GCM, non extractable : scelle les graines X-Wing du trousseau. */
  readonly seedKey: CryptoKey
}

/** Clés de chaque poignée créée par createKeyring, hors de la poignée. */
const SECRETS = new WeakMap<Keyring, KeyringSecrets>()

/** Interne à shared/crypto : une poignée figée, dont les clés ne sont lisibles que par keyringSecrets. */
export function createKeyring(keyring: Keyring, secrets: KeyringSecrets): Keyring {
  if (secrets.subkeyKeys.length !== keyring.subkeys.length) {
    throw new TypeError('une clé privée par sous-clé')
  }
  const handle: Keyring = Object.freeze({
    userId: keyring.userId,
    identityPublicKey: Uint8Array.from(keyring.identityPublicKey),
    subkeys: Object.freeze(
      keyring.subkeys.map((subkey) =>
        Object.freeze({
          ekId: Uint8Array.from(subkey.ekId),
          kem: subkey.kem,
          publicKey: Uint8Array.from(subkey.publicKey),
          createdAt: subkey.createdAt,
          expiresAt: subkey.expiresAt,
        }),
      ),
    ),
    createdAt: keyring.createdAt,
  })
  SECRETS.set(handle, secrets)
  return handle
}

/** Interne à shared/crypto : les clés d'une poignée ; une poignée qui n'en vient pas n'en a pas. */
export function keyringSecrets(keyring: Keyring): KeyringSecrets {
  const secrets = SECRETS.get(keyring)
  if (secrets === undefined) {
    throw new TypeError('trousseau inconnu : créé hors de shared/crypto')
  }
  return secrets
}

/** Signature Ed25519 par l'IK du trousseau (KEY-03, KEY-05, CDC 7.5) ; interne à shared/crypto. */
export async function signWithIdentity(
  keyring: Keyring,
  data: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(
    await crypto.subtle.sign('Ed25519', keyringSecrets(keyring).identityKey, data),
  )
}

export interface NewKeyring {
  readonly keyring: Keyring
  readonly vault: VaultPayload
}

/** Sous-clé en clair, le temps de construire le coffre : PKCS#8 en X25519, graine en X-Wing (PROTOCOL.md 5.2). */
export type SubkeyExport = {
  readonly ekId: Uint8Array
  readonly createdAt: number
  readonly expiresAt: number
} & (
  | { readonly kem: typeof KEM; readonly pkcs8: Uint8Array }
  | { readonly kem: typeof XWING_KEM; readonly seed: Uint8Array }
)

/** Les octets secrets d'une sous-clé en clair. */
function secretOf(subkey: SubkeyExport): Uint8Array {
  return subkey.kem === KEM ? subkey.pkcs8 : subkey.seed
}

/** Trousseau en clair, le temps de construire le coffre : PKCS#8 et graines en mémoire seulement (KEY-40). */
export interface KeyringExport {
  readonly userId: string
  readonly ik: Uint8Array
  readonly eks: readonly SubkeyExport[]
  readonly createdAt: number
}

const bytes = z.string().regex(/^[A-Za-z0-9_-]*$/)
const millis = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/**
 * PROTOCOL.md 5.2 : un champ inconnu, un autre format ou une autre valeur de kem sont refusés ; une sous-clé X-Wing
 * porte `seed` et n'existe qu'en version 2.
 */
const KeyringJson = z
  .strictObject({
    v: z.union([z.literal(1), z.literal(FORMAT_VERSION)]),
    userId: z.string(),
    ik: bytes,
    eks: z
      .array(
        z.discriminatedUnion('kem', [
          z.strictObject({
            ekId: bytes,
            kem: z.literal(KEM),
            pkcs8: bytes,
            createdAt: millis,
            expiresAt: millis,
          }),
          z.strictObject({
            ekId: bytes,
            kem: z.literal(XWING_KEM),
            seed: bytes,
            createdAt: millis,
            expiresAt: millis,
          }),
        ]),
      )
      .min(1),
    createdAt: millis,
  })
  .refine((json) => json.v === FORMAT_VERSION || json.eks.every((subkey) => subkey.kem === KEM))

/** Une entrée du trousseau relu, en sous-clé en clair ; `held` garde chaque tampon secret pour l'effacer. */
function exportOf(
  subkey: z.infer<typeof KeyringJson>['eks'][number],
  held: <T extends Uint8Array>(buffer: T) => T,
): SubkeyExport {
  const common = {
    ekId: fromBase64Url(subkey.ekId),
    createdAt: subkey.createdAt,
    expiresAt: subkey.expiresAt,
  }
  return subkey.kem === KEM
    ? { ...common, kem: KEM, pkcs8: held(fromBase64Url(subkey.pkcs8)) }
    : { ...common, kem: XWING_KEM, seed: held(fromBase64Url(subkey.seed)) }
}

/** PROTOCOL.md 5.2 : JSON compact, champs dans l'ordre du protocole. */
export function serializeKeyring(keyring: KeyringExport): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    JSON.stringify({
      v: FORMAT_VERSION,
      userId: keyring.userId,
      ik: toBase64Url(keyring.ik),
      eks: keyring.eks.map((subkey) => ({
        ekId: toBase64Url(subkey.ekId),
        kem: subkey.kem,
        ...(subkey.kem === KEM
          ? { pkcs8: toBase64Url(subkey.pkcs8) }
          : { seed: toBase64Url(subkey.seed) }),
        createdAt: subkey.createdAt,
        expiresAt: subkey.expiresAt,
      })),
      createdAt: keyring.createdAt,
    }),
  )
}

/**
 * KEY-02, KEY-40 : IK, EK et VDK neuves, et leur coffre sous la clé de récupération que l'utilisateur vient de
 * confirmer (ADR 0029, point 2) : version 1 à la première connexion, version suivant l'enregistrée pour remplacer le
 * coffre d'une identité réinitialisée (KEY-34, ADR 0036 point 2). Rien n'est publié ni enregistré ici : le parcours le
 * fera, coffre d'abord.
 */
export async function generateKeyring(
  userId: string,
  recoveryKey: RecoveryKey,
  now: number,
  vaultVersion = 1,
): Promise<NewKeyring> {
  if (!Number.isSafeInteger(vaultVersion) || vaultVersion < 1) {
    throw new TypeError('KEY-32 : la version d’un coffre est un entier à partir de 1')
  }
  // KEY-40 : chaque tampon secret est remis à zéro à la sortie, même sur une exception.
  const buffers: Uint8Array[] = []
  const held = <T extends Uint8Array>(buffer: T): T => {
    buffers.push(buffer)
    return buffer
  }
  try {
    const ik = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])
    const ikPkcs8 = held(new Uint8Array(await crypto.subtle.exportKey('pkcs8', ik.privateKey)))
    // MSG-50, ADR 0060 : la sous-clé d'un compte est X-Wing (décision 3), accompagnée d'une X25519 de transition, jamais
    // renouvelée, pour les membres pas encore passés à X-Wing (décision 10).
    const seed = held(newSeed())
    const seedKey = await newSeedKey()
    const ek = await generateX25519(true, ['deriveBits'])
    const ekPkcs8 = held(new Uint8Array(await crypto.subtle.exportKey('pkcs8', ek.privateKey)))
    const vdk = held(crypto.getRandomValues(new Uint8Array(VDK_BYTES)))
    const subkey = <K extends Kem>(kem: K) => ({
      ekId: crypto.getRandomValues(new Uint8Array(EK_ID_BYTES)),
      kem,
      createdAt: now,
      expiresAt: now + SUBKEY_VALIDITY_MS,
    })
    const xwing = subkey(XWING_KEM)
    const transition = subkey(KEM)
    const plaintext = held(
      serializeKeyring({
        userId,
        ik: ikPkcs8,
        eks: [
          { ...xwing, seed },
          { ...transition, pkcs8: ekPkcs8 },
        ],
        createdAt: now,
      }),
    )
    const vault = await sealVault({ userId, vaultVersion, recoveryKey, vdk, plaintext })
    const keyring = createKeyring(
      {
        userId,
        identityPublicKey: new Uint8Array(await crypto.subtle.exportKey('raw', ik.publicKey)),
        subkeys: [
          { ...xwing, publicKey: await xwingPublicKey(seed) },
          {
            ...transition,
            publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', ek.publicKey)),
          },
        ],
        createdAt: now,
      },
      {
        identityKey: await crypto.subtle.importKey('pkcs8', ikPkcs8, 'Ed25519', false, ['sign']),
        subkeyKeys: [
          await sealSeed(seedKey, seed),
          await crypto.subtle.importKey('pkcs8', ekPkcs8, 'X25519', false, ['deriveBits']),
        ],
        vdk: await crypto.subtle.importKey('raw', vdk, 'AES-GCM', false, ['encrypt', 'decrypt']),
        seedKey,
      },
    )
    return { keyring, vault }
  } finally {
    for (const buffer of buffers) {
      buffer.fill(0)
    }
  }
}

/**
 * KEY-33 : ouvre le coffre par RK et rend le trousseau, clés non extractables. Une RK fausse, un coffre d'un autre
 * compte ou d'une autre version, ou un trousseau mal formé lèvent VaultOpenError, sans trousseau partiel.
 */
export async function openVault(
  userId: string,
  payload: VaultPayload,
  recoveryKey: RecoveryKey,
): Promise<Keyring> {
  const { vdk, plaintext } = await openVaultBytes(userId, payload, recoveryKey)
  return keyringFromPlaintext(userId, plaintext, vdk)
}

/**
 * KEY-32, PROTOCOL.md 5.5 : relit une version du coffre avec la seule VDK du trousseau, sans la clé de récupération ;
 * mêmes contrôles et mêmes refus que openVault. Le trousseau relu DOIT contenir toutes les sous-clés de celui de
 * l'appareil : une version plus ancienne, resservie, en perdrait ('keyring').
 */
export async function reopenVault(keyring: Keyring, payload: VaultPayload): Promise<Keyring> {
  const { vdk } = keyringSecrets(keyring)
  const plaintext = await decryptBlob(keyring.userId, payload, vdk)
  const reopened = await keyringFromPlaintext(keyring.userId, plaintext, vdk)
  if (!keepsSubkeys(keyring, reopened.subkeys)) {
    throw new VaultOpenError('keyring')
  }
  return reopened
}

/**
 * PROTOCOL.md 5.3, ADR 0054 (décision 16) : `next` peut remplacer `present` sur l'appareil s'il porte la même IK et
 * toutes ses sous-clés ; un ancien coffre rejoué en perdrait.
 */
export function keepsKeyring(present: Keyring, next: Keyring): boolean {
  return (
    equalBytes(present.identityPublicKey, next.identityPublicKey) &&
    keepsSubkeys(present, next.subkeys)
  )
}

/** PROTOCOL.md 5.5 : chaque sous-clé du trousseau de l'appareil se retrouve parmi `kept`. */
function keepsSubkeys(keyring: Keyring, kept: readonly { readonly ekId: Uint8Array }[]): boolean {
  return keyring.subkeys.every((local) =>
    kept.some((subkey) => equalBytes(subkey.ekId, local.ekId)),
  )
}

/**
 * KEY-32, PROTOCOL.md 5.5 : ajoute au coffre une sous-clé neuve de 45 jours, en version suivante rechiffrée par la VDK.
 * Le coffre relu DOIT contenir toutes les sous-clés du trousseau : une version plus ancienne, resservie, en
 * perdrait. Rien n'est publié ni enregistré ici ; la sous-clé n'existe qu'en mémoire jusqu'à l'écriture du coffre.
 */
export async function addSubkey(
  keyring: Keyring,
  payload: VaultPayload,
  now: number,
): Promise<NewKeyring> {
  // MSG-50, ADR 0060 (décision 3) : toute nouvelle sous-clé est X-Wing. KEY-40 : la graine est remise à zéro à la
  // sortie, même sur un refus du coffre relu.
  const seed = newSeed()
  try {
    return await nextVersion(keyring, payload, (eks) => [
      ...eks,
      {
        ekId: crypto.getRandomValues(new Uint8Array(EK_ID_BYTES)),
        kem: XWING_KEM,
        seed,
        createdAt: now,
        expiresAt: now + SUBKEY_VALIDITY_MS,
      },
    ])
  } finally {
    seed.fill(0)
  }
}

/**
 * ADR 0029 (point 11), PROTOCOL.md 5.5 : redate une sous-clé jamais publiée (`createdAt` = `now`, 45 jours), en version
 * suivante rechiffrée par la VDK : une reprise qui échoue réutilise la même sous-clé au lieu d'en ajouter une, et le
 * coffre ne grossit pas. Aucune clé n'est retirée ; mêmes contrôles qu'addSubkey, et une sous-clé absente du coffre
 * relu le refuse ('keyring').
 */
export async function redateSubkey(
  keyring: Keyring,
  payload: VaultPayload,
  ekId: Uint8Array,
  now: number,
): Promise<NewKeyring> {
  return nextVersion(keyring, payload, (eks) => {
    if (!eks.some((subkey) => equalBytes(subkey.ekId, ekId))) {
      throw new VaultOpenError('keyring')
    }
    return eks.map((subkey) =>
      equalBytes(subkey.ekId, ekId)
        ? { ...subkey, createdAt: now, expiresAt: now + SUBKEY_VALIDITY_MS }
        : subkey,
    )
  })
}

/**
 * KEY-35, PROTOCOL.md 5.7 : version suivante du coffre sous une nouvelle VDK, elle-même protégée par la nouvelle clé de
 * récupération (sel, nonceK et nonceB neufs) ; le trousseau relu par l'ancienne VDK, qui DOIT contenir toutes les
 * sous-clés de l'appareil, est rechiffré tel quel. Rend aussi le trousseau à la nouvelle VDK, que l'appareil enregistre
 * une fois le coffre écrit. Rien n'est envoyé ni enregistré ici.
 */
export async function rewrapVault(
  keyring: Keyring,
  payload: VaultPayload,
  recoveryKey: RecoveryKey,
): Promise<NewKeyring> {
  const { userId } = keyring
  const vaultVersion = payload.vaultVersion + 1
  const plaintext = await decryptBlob(userId, payload, keyringSecrets(keyring).vdk)
  // KEY-40 : chaque tampon secret est remis à zéro à la sortie, même sur une exception.
  const buffers: Uint8Array[] = [plaintext]
  try {
    if (!Number.isSafeInteger(vaultVersion)) {
      throw new VaultOpenError('format')
    }
    const json = parsedKeyring(userId, plaintext)
    if (
      !keepsSubkeys(
        keyring,
        json.eks.map((subkey) => ({ ekId: fromBase64Url(subkey.ekId) })),
      )
    ) {
      throw new VaultOpenError('keyring')
    }
    const vdk = crypto.getRandomValues(new Uint8Array(VDK_BYTES))
    buffers.push(vdk)
    const vault = await sealVault({ userId, vaultVersion, recoveryKey, vdk, plaintext })
    const vdkKey = await crypto.subtle.importKey('raw', vdk, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ])
    return {
      keyring: await keyringFromPlaintext(userId, Uint8Array.from(plaintext), vdkKey),
      vault,
    }
  } finally {
    for (const buffer of buffers) {
      buffer.fill(0)
    }
  }
}

/**
 * PROTOCOL.md 5.5 : version suivante du coffre, rechiffrée par la VDK, après `edit` des sous-clés du trousseau relu. Le
 * coffre relu DOIT contenir toutes les sous-clés de l'appareil.
 */
async function nextVersion(
  keyring: Keyring,
  payload: VaultPayload,
  edit: (eks: readonly SubkeyExport[]) => readonly SubkeyExport[],
): Promise<NewKeyring> {
  const { userId } = keyring
  const { vdk } = keyringSecrets(keyring)
  const current = await decryptBlob(userId, payload, vdk)
  // KEY-40 : chaque tampon secret est remis à zéro à la sortie, même sur une exception.
  const buffers: Uint8Array[] = [current]
  const held = <T extends Uint8Array>(buffer: T): T => {
    buffers.push(buffer)
    return buffer
  }
  try {
    const json = parsedKeyring(userId, current)
    const eks = json.eks.map((subkey) => exportOf(subkey, held))
    if (!keepsSubkeys(keyring, eks)) {
      throw new VaultOpenError('keyring')
    }
    const edited = edit(eks)
    for (const subkey of edited) {
      held(secretOf(subkey))
    }
    const plaintext = held(
      serializeKeyring({
        userId,
        ik: held(fromBase64Url(json.ik)),
        eks: edited,
        createdAt: json.createdAt,
      }),
    )
    const vault = await sealNextVersion(userId, payload, vdk, plaintext)
    return { keyring: await keyringFromPlaintext(userId, Uint8Array.from(plaintext), vdk), vault }
  } finally {
    for (const buffer of buffers) {
      buffer.fill(0)
    }
  }
}

/** PROTOCOL.md 5.2 : relecture stricte du trousseau en clair ; tout écart refuse le coffre à l'étage 'keyring'. */
function parsedKeyring(userId: string, plaintext: Uint8Array): z.infer<typeof KeyringJson> {
  try {
    const json = KeyringJson.parse(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext)),
    )
    if (json.userId !== userId) {
      throw new VaultOpenError('keyring')
    }
    return json
  } catch (error) {
    throw error instanceof VaultOpenError ? error : new VaultOpenError('keyring', { cause: error })
  }
}

/** Trousseau relu de son clair, clés importées non extractables ; le clair est remis à zéro à la sortie. */
async function keyringFromPlaintext(
  userId: string,
  plaintext: Uint8Array<ArrayBuffer>,
  vdk: CryptoKey,
): Promise<Keyring> {
  try {
    const json = parsedKeyring(userId, plaintext)
    const identity = await importPrivate(fromBase64Url(json.ik), 'Ed25519', ['sign'])
    const seedKey = await newSeedKey()
    const subkeys = await Promise.all(
      json.eks.map(async (subkey) => {
        const ekId = fromBase64Url(subkey.ekId)
        if (ekId.length !== EK_ID_BYTES) {
          throw new VaultOpenError('keyring')
        }
        const key =
          subkey.kem === KEM
            ? await importPrivate(fromBase64Url(subkey.pkcs8), 'X25519', ['deriveBits'])
            : await importSeed(seedKey, fromBase64Url(subkey.seed))
        const info: SubkeyInfo = {
          ekId,
          kem: subkey.kem,
          publicKey: key.publicKey,
          createdAt: subkey.createdAt,
          expiresAt: subkey.expiresAt,
        }
        return { info, privateKey: key.privateKey }
      }),
    )
    return createKeyring(
      {
        userId,
        identityPublicKey: identity.publicKey,
        subkeys: subkeys.map((subkey) => subkey.info),
        createdAt: json.createdAt,
      },
      {
        identityKey: identity.privateKey,
        subkeyKeys: subkeys.map((subkey) => subkey.privateKey),
        vdk,
        seedKey,
      },
    )
  } catch (error) {
    throw error instanceof VaultOpenError ? error : new VaultOpenError('keyring', { cause: error })
  } finally {
    plaintext.fill(0)
  }
}

/** MSG-50 : graine X-Wing scellée sous `seedKey` et sa clé publique ; la graine est remise à zéro à la sortie. */
async function importSeed(
  seedKey: CryptoKey,
  seed: Uint8Array<ArrayBuffer>,
): Promise<{ privateKey: SealedSeed; publicKey: Uint8Array<ArrayBuffer> }> {
  try {
    if (seed.length !== XWING_SEED_BYTES) {
      throw new VaultOpenError('keyring')
    }
    return { privateKey: await sealSeed(seedKey, seed), publicKey: await xwingPublicKey(seed) }
  } finally {
    seed.fill(0)
  }
}

/**
 * CDC 7.7, étape 3 : le destinataire HPKE de la sous-clé `index` du trousseau, le temps d'`action` ; une graine X-Wing
 * n'est déchiffrée que pour lui, puis effacée (ADR 0060, décision 6). Interne à shared/crypto.
 */
export async function withSubkeyRecipient<T>(
  keyring: Keyring,
  index: number,
  action: (recipient: CekRecipient) => Promise<T>,
): Promise<T | undefined> {
  const secrets = keyringSecrets(keyring)
  const key = secrets.subkeyKeys[index]
  const subkey = keyring.subkeys[index]
  if (key === undefined || subkey === undefined) {
    return undefined
  }
  if (key instanceof CryptoKey) {
    return subkey.kem === KEM
      ? action({ kem: KEM, privateKey: key, publicKey: subkey.publicKey })
      : undefined
  }
  return subkey.kem === XWING_KEM
    ? withSeed(secrets.seedKey, key, (seed) => action({ kem: XWING_KEM, seed }))
    : undefined
}

/** Clé privée non extractable et sa clé publique, relue dans le JWK d'une importation passagère en mémoire. */
async function importPrivate(
  pkcs8: Uint8Array<ArrayBuffer>,
  algorithm: 'Ed25519' | 'X25519',
  usages: KeyUsage[],
): Promise<{ privateKey: CryptoKey; publicKey: Uint8Array<ArrayBuffer> }> {
  try {
    const passing = await crypto.subtle.importKey('pkcs8', pkcs8, algorithm, true, usages)
    const { x } = await crypto.subtle.exportKey('jwk', passing)
    if (x === undefined) {
      throw new VaultOpenError('keyring')
    }
    return {
      privateKey: await crypto.subtle.importKey('pkcs8', pkcs8, algorithm, false, usages),
      publicKey: fromBase64Url(x),
    }
  } finally {
    pkcs8.fill(0)
  }
}
