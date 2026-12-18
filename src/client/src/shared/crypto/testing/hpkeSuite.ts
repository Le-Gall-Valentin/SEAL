/**
 * KEY-22, CDC 7.1 : encapsulation de la CEK par HPKE (mode base, DHKEM X25519 HKDF-SHA256, HKDF-SHA256,
 * AES-256-GCM), commune aux tests sous Node et dans Chromium. Réservé aux tests.
 */
import { Aes256Gcm, CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from '@hpke/core'
import { describe, expect, it } from 'vitest'
import { HpkeOpenError, HpkeSealError, openCek, sealCek } from '../hpke'
import { KEM, XWING_KEM } from '../identity'
import { generateX25519 } from '../webcrypto'
import { newSeed, xwingPublicKey } from '../xwing'
import { flipByte, fromHex, SMALL_ORDER_X25519 } from './bytesForTests'
import { allZero, watchEncrypt } from './subtleWatch'

const INFO = new TextEncoder().encode('info du destinataire')
const AAD = new TextEncoder().encode('en-tête du message')

/** Une paire X25519 dont la clé privée, comme au trousseau, n'est pas extractable. */
async function recipient(): Promise<{
  readonly key: {
    readonly kem: typeof KEM
    readonly privateKey: CryptoKey
    readonly publicKey: Uint8Array
  }
}> {
  const pair = await generateX25519(false, ['deriveBits'])
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  return { key: { kem: KEM, privateKey: pair.privateKey, publicKey } }
}

/** Une graine X-Wing et sa clé publique (MSG-50). */
async function xwingRecipient(): Promise<{
  readonly key: { readonly kem: typeof XWING_KEM; readonly seed: Uint8Array }
  readonly publicKey: Uint8Array
}> {
  const seed = newSeed()
  return { key: { kem: XWING_KEM, seed }, publicKey: await xwingPublicKey(seed) }
}

export function describeHpke(engine: string): void {
  describe(`KEY-22 : encapsulation de la CEK par HPKE (${engine})`, () => {
    it('KEY-22 : la clé privée non extractable d’une EK du trousseau ouvre ce que scelle sa clé publique', async () => {
      const { key } = await recipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))

      const { enc, wrappedCek } = await sealCek(KEM, key.publicKey, INFO, AAD, cek)
      const opened = await openCek(key, enc, wrappedCek, INFO, AAD)

      expect(key.privateKey.extractable).toBe(false)
      expect(opened).toEqual(cek)
      expect(enc).toHaveLength(32)
      expect(wrappedCek).toHaveLength(48)
    })

    it('CDC 7.3 : une autre info, une autre AAD ou une autre clé ne l’ouvrent pas', async () => {
      const { key } = await recipient()
      const other = await recipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))
      const { enc, wrappedCek } = await sealCek(KEM, key.publicKey, INFO, AAD, cek)

      // Chaque ouverture part au moment où elle est attendue : une promesse rejetée avant d'être écoutée serait
      // signalée comme une erreur non gérée.
      for (const attempt of [
        () => openCek(key, enc, wrappedCek, new TextEncoder().encode('autre info'), AAD),
        () => openCek(key, enc, wrappedCek, INFO, new TextEncoder().encode('autre en-tête')),
        () => openCek(other.key, enc, wrappedCek, INFO, AAD),
      ]) {
        await expect(attempt()).rejects.toBeInstanceOf(HpkeOpenError)
      }
    })

    it('QA-04 : chaque octet de enc ou de la CEK encapsulée, altéré, fait échouer l’ouverture', async () => {
      const { key } = await recipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))
      const { enc, wrappedCek } = await sealCek(KEM, key.publicKey, INFO, AAD, cek)

      for (let index = 0; index < enc.length; index += 1) {
        await expect(
          openCek(key, flipByte(enc, index), wrappedCek, INFO, AAD),
          `enc ${String(index)}`,
        ).rejects.toBeInstanceOf(HpkeOpenError)
      }
      for (let index = 0; index < wrappedCek.length; index += 1) {
        await expect(
          openCek(key, enc, flipByte(wrappedCek, index), INFO, AAD),
          `wrappedCek ${String(index)}`,
        ).rejects.toBeInstanceOf(HpkeOpenError)
      }
    })

    it('KEY-22, RFC 9180 (7.1.4) : une clé publique d’ordre faible n’est jamais scellée, ni un enc d’ordre faible ouvert', async () => {
      const { key } = await recipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))

      for (const [name, point] of SMALL_ORDER_X25519) {
        await expect(sealCek(KEM, fromHex(point), INFO, AAD, cek), name).rejects.toBeInstanceOf(
          HpkeSealError,
        )
        await expect(
          openCek(key, fromHex(point), new Uint8Array(48), INFO, AAD),
          name,
        ).rejects.toBeInstanceOf(HpkeOpenError)
      }
    })

    it('CDC 7.5, étape 8 : HPKE ne garde aucune copie de la CEK, celle de l’appelant reste à lui', async () => {
      const { key } = await recipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))
      const encrypted = watchEncrypt()
      try {
        await sealCek(KEM, key.publicKey, INFO, AAD, cek)
      } finally {
        encrypted.restore()
      }

      expect(encrypted.seen).toHaveLength(1)
      expect(allZero(encrypted.seen)).toBe(true)
      expect(allZero([cek])).toBe(false)
    })

    it('CDC 7.1 : une CEK d’une autre taille que 32 octets n’est pas scellée', async () => {
      const { key } = await recipient()

      await expect(
        sealCek(KEM, key.publicKey, INFO, AAD, new Uint8Array(31)),
      ).rejects.toBeInstanceOf(RangeError)
    })

    it('MSG-50 : une graine X-Wing ouvre ce que scelle sa clé publique, sous une encapsulation de 1 120 octets', async () => {
      const { key, publicKey } = await xwingRecipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))

      const { enc, wrappedCek } = await sealCek(XWING_KEM, publicKey, INFO, AAD, cek)

      expect(publicKey).toHaveLength(1216)
      expect(enc).toHaveLength(1120)
      expect(wrappedCek).toHaveLength(48)
      expect(await openCek(key, enc, wrappedCek, INFO, AAD)).toEqual(cek)
    })

    it('MSG-50 : sous X-Wing, une autre graine, une autre info, ou un octet altéré de ct_M ou de ct_X n’ouvrent pas', async () => {
      const { key, publicKey } = await xwingRecipient()
      const other = await xwingRecipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))
      const { enc, wrappedCek } = await sealCek(XWING_KEM, publicKey, INFO, AAD, cek)

      for (const attempt of [
        () => openCek(other.key, enc, wrappedCek, INFO, AAD),
        () => openCek(key, enc, wrappedCek, new TextEncoder().encode('autre info'), AAD),
        ...[0, 543, 1087, 1088, 1119].map(
          (index) => () => openCek(key, flipByte(enc, index), wrappedCek, INFO, AAD),
        ),
      ]) {
        await expect(attempt()).rejects.toBeInstanceOf(HpkeOpenError)
      }
    })

    it('MSG-50 : une clé publique X25519 n’est pas scellée comme X-Wing, ni une clé X-Wing comme X25519', async () => {
      const { key } = await recipient()
      const { publicKey } = await xwingRecipient()
      const cek = crypto.getRandomValues(new Uint8Array(32))

      await expect(sealCek(XWING_KEM, key.publicKey, INFO, AAD, cek)).rejects.toBeInstanceOf(
        HpkeSealError,
      )
      await expect(sealCek(KEM, publicKey, INFO, AAD, cek)).rejects.toBeInstanceOf(HpkeSealError)
    })

    it('CDC 7.1 : une CEK encapsulée d’une autre taille que 32 octets n’est pas ouverte', async () => {
      const { key } = await recipient()
      const suite = new CipherSuite({
        kem: new DhkemX25519HkdfSha256(),
        kdf: new HkdfSha256(),
        aead: new Aes256Gcm(),
      })
      const { enc, ct } = await suite.seal(
        {
          recipientPublicKey: await suite.kem.importKey(
            'raw',
            Uint8Array.from(key.publicKey).buffer,
            true,
          ),
          info: INFO,
        },
        new Uint8Array(16),
        AAD,
      )

      await expect(
        openCek(key, new Uint8Array(enc), new Uint8Array(ct), INFO, AAD),
      ).rejects.toBeInstanceOf(HpkeOpenError)
    })
  })
}
