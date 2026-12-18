/**
 * CDC 7.1, KEY-22 (ADR 0030, point 1) : encapsulation de la CEK pour un destinataire, par HPKE (RFC 9180) en mode
 * base : DHKEM(X25519, HKDF-SHA256) ou, en P2, X-Wing (MSG-50, ADR 0060), puis HKDF-SHA256 et AES-256-GCM. Le
 * destinataire ouvre avec sa paire : la clé privée non extractable de son trousseau et la clé publique relue, ou la
 * paire X-Wing dérivée de sa graine. Seul shared/crypto importe @hpke (ESLint).
 */
import { Aes256Gcm, CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from '@hpke/core'
import { KEM, type Kem, XWING_KEM } from './identity'
import { CEK_BYTES } from './protocol'
import { withXWingPair, XWING } from './xwing'

const SUITES: Record<Kem, CipherSuite> = {
  [KEM]: new CipherSuite({
    kem: new DhkemX25519HkdfSha256(),
    kdf: new HkdfSha256(),
    aead: new Aes256Gcm(),
  }),
  [XWING_KEM]: new CipherSuite({ kem: XWING, kdf: new HkdfSha256(), aead: new Aes256Gcm() }),
}

/** La CEK ne s'ouvre pas : autre clé, autre info, autre AAD, ou un octet altéré. Rien de plus n'est dit. */
export class HpkeOpenError extends Error {
  override readonly name = 'HpkeOpenError'

  constructor(options?: ErrorOptions) {
    super('encapsulation illisible', options)
  }
}

/** RFC 9180 (7.1.4) : la clé publique du destinataire est hors de la courbe ou d'ordre faible ; rien n'est scellé. */
export class HpkeSealError extends Error {
  override readonly name = 'HpkeSealError'

  constructor(options?: ErrorOptions) {
    super('clé publique du destinataire inutilisable', options)
  }
}

export interface SealedCek {
  /** Encapsulation : clé publique éphémère de 32 octets, ou 1 120 octets sous X-Wing. */
  readonly enc: Uint8Array<ArrayBuffer>
  /** CEK chiffrée et son étiquette, 48 octets. */
  readonly wrappedCek: Uint8Array<ArrayBuffer>
}

/** Le destinataire d'une encapsulation : sa paire X25519, ou la graine de sa sous-clé X-Wing (effacée par l'appelant). */
export type CekRecipient =
  | { readonly kem: typeof KEM; readonly privateKey: CryptoKey; readonly publicKey: Uint8Array }
  | { readonly kem: typeof XWING_KEM; readonly seed: Uint8Array }

/**
 * Scelle la CEK pour la clé publique du destinataire, sous le KEM de sa sous-clé ; une clé inutilisable lève
 * HpkeSealError. `ephemeral` fixe l'aléa de l'encapsulation (32 octets en X25519, 64 en X-Wing) : réservé aux vecteurs
 * (interne à shared/crypto, jamais exporté de l'index).
 */
export async function sealCek(
  kem: Kem,
  recipientPublicKey: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  cek: Uint8Array,
  ephemeral?: Uint8Array,
): Promise<SealedCek> {
  if (cek.length !== CEK_BYTES) {
    throw new RangeError('la CEK fait 32 octets')
  }
  // PROTOCOL.md 6.2 (ADR 0030, point 9) : @hpke recopie une vue, jamais un ArrayBuffer exact. La CEK lui est confiée
  // dans une copie à soi, effacée une fois scellée ; celle de l'appelant reste à lui.
  const exact = Uint8Array.from(cek)
  let sealed
  try {
    sealed = await SUITES[kem].seal(
      {
        recipientPublicKey: await importPublic(kem, recipientPublicKey),
        info,
        ...(ephemeral === undefined ? {} : { ekm: ephemeral }),
      },
      exact.buffer,
      aad,
    )
  } catch (error) {
    // WebCrypto refuse un secret DH nul : une clé d'ordre faible ne donne jamais une CEK lisible par tous.
    throw new HpkeSealError({ cause: error })
  } finally {
    exact.fill(0)
  }
  return { enc: new Uint8Array(sealed.enc), wrappedCek: new Uint8Array(sealed.ct) }
}

/** Ouvre la CEK avec la paire du destinataire ; tout échec lève HpkeOpenError. */
export async function openCek(
  recipient: CekRecipient,
  enc: Uint8Array,
  wrappedCek: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const open = async (recipientKey: CryptoKeyPair) =>
      new Uint8Array(await SUITES[recipient.kem].open({ recipientKey, enc, info }, wrappedCek, aad))
    const cek =
      recipient.kem === KEM
        ? await open({
            privateKey: recipient.privateKey,
            publicKey: await importPublic(KEM, recipient.publicKey),
          })
        : await withXWingPair(recipient.seed, open)
    if (cek.length !== CEK_BYTES) {
      cek.fill(0)
      throw new HpkeOpenError()
    }
    return cek
  } catch (error) {
    throw error instanceof HpkeOpenError ? error : new HpkeOpenError({ cause: error })
  }
}

/** Clé publique brute du KEM, copiée dans un ArrayBuffer à sa taille exacte. */
async function importPublic(kem: Kem, publicKey: Uint8Array): Promise<CryptoKey> {
  return SUITES[kem].kem.importKey('raw', Uint8Array.from(publicKey).buffer, true)
}
