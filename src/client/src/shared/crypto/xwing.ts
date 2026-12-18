/**
 * MSG-50, ADR 0060 : X-Wing (draft-connolly-cfrg-xwing-kem-11) par @hpke/hybridkem-x-wing, interne à shared/crypto.
 * La bibliothèque manipule des octets, pas des CryptoKey : la graine de 32 octets n'est gardée que scellée en
 * AES-256-GCM par une CryptoKey non extractable du trousseau (décision 6), et n'est déchiffrée que le temps d'un usage,
 * puis effacée.
 */
import { XWing } from '@hpke/hybridkem-x-wing'
import { AES_GCM_NONCE_BYTES, XWING_PUBLIC_KEY_BYTES, XWING_SEED_BYTES } from './protocol'

/** Le KEM X-Wing de HPKE (identifiant 0x647a), partagé par les suites et les dérivations. */
export const XWING = new XWing()

/** Graine X-Wing scellée sous la clé de graines du trousseau ; seul ce module l'ouvre. */
export interface SealedSeed {
  readonly nonce: Uint8Array<ArrayBuffer>
  readonly sealed: Uint8Array<ArrayBuffer>
}

/** Une graine neuve, tirée par le générateur du navigateur ; l'appelant l'efface. */
export function newSeed(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(XWING_SEED_BYTES))
}

/**
 * La paire X-Wing d'une graine (5.2 du brouillon), le temps d'`action` (ADR 0060, décision 14). La bibliothèque lit l'ArrayBuffer entier
 * de ce qu'elle reçoit : elle reçoit donc une copie exacte, effacée ensuite comme la clé privée qu'elle en garde
 * (`privateKey.key`). La graine reste à l'appelant.
 */
export async function withXWingPair<T>(
  seed: Uint8Array,
  action: (pair: CryptoKeyPair) => Promise<T>,
): Promise<T> {
  if (seed.length !== XWING_SEED_BYTES) {
    throw new RangeError('MSG-50 : une graine X-Wing fait 32 octets')
  }
  const copy = Uint8Array.from(seed)
  let pair: CryptoKeyPair | undefined
  try {
    pair = await XWING.generateKeyPairDerand(copy)
    return await action(pair)
  } finally {
    copy.fill(0)
    if (pair !== undefined) {
      erasePrivateKey(pair.privateKey)
    }
  }
}

/** Efface les octets que la bibliothèque garde dans sa clé privée (XCryptoKey de @hpke/common). */
function erasePrivateKey(privateKey: CryptoKey): void {
  const key: unknown = Reflect.get(privateKey, 'key')
  if (key instanceof Uint8Array) {
    key.fill(0)
  }
}

/** La clé publique X-Wing d'une graine, 1 216 octets. */
export async function xwingPublicKey(seed: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const publicKey = await withXWingPair(
    seed,
    async (pair) => new Uint8Array(await XWING.serializePublicKey(pair.publicKey)),
  )
  if (publicKey.length !== XWING_PUBLIC_KEY_BYTES) {
    throw new RangeError('MSG-50 : clé publique X-Wing de 1 216 octets attendue')
  }
  return publicKey
}

/** Une clé de graines neuve : AES-256-GCM, non extractable (KEY-40). */
export async function newSeedKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Scelle une graine sous la clé de graines ; la graine reste à l'appelant, qui l'efface. */
export async function sealSeed(seedKey: CryptoKey, seed: Uint8Array): Promise<SealedSeed> {
  const nonce = crypto.getRandomValues(new Uint8Array(AES_GCM_NONCE_BYTES))
  const plain = Uint8Array.from(seed)
  try {
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, seedKey, plain),
    )
    return { nonce, sealed }
  } finally {
    plain.fill(0)
  }
}

/** La graine d'une graine scellée, le temps d'`action` ; elle est effacée ensuite, même sur une exception. */
export async function withSeed<T>(
  seedKey: CryptoKey,
  sealed: SealedSeed,
  action: (seed: Uint8Array<ArrayBuffer>) => Promise<T>,
): Promise<T> {
  const seed = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.nonce }, seedKey, sealed.sealed),
  )
  try {
    return await action(seed)
  } finally {
    seed.fill(0)
  }
}
