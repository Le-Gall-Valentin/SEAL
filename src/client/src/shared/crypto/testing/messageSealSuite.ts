/**
 * CDC 7.5 (étapes 3 à 7), PROTOCOL.md 6.4 : scellement d'un message, commun aux tests sous Node et dans Chromium.
 * L'émetteur et Bob sont ceux de messageParties.ts ; leurs sous-clés passent par chooseSubkey. Réservé aux tests.
 */
import { describe, expect, it } from 'vitest'
import { fromBase64Url, toBase64Url } from '../base64url'
import { HpkeSealError, openCek } from '../hpke'
import { KEM, XWING_KEM } from '../identity'
import { createKeyring, type Keyring, keyringSecrets } from '../keyring'
import {
  decodeSignedPayload,
  encodeMessageAad,
  encodeWrapInfo,
  type EnvelopeHeader,
  type EnvelopeWire,
  MESSAGE_SUITE,
  MessageFormatError,
  type SignedPayloadFields,
  XWING_SUITE,
} from '../messageFormat'
import { openMessage } from '../openMessage'
import { SUBKEY_VALIDITY_MS } from '../protocol'
import { chooseSubkey, type ChosenSubkey, SubkeyUnavailableError } from '../recipientKeys'
import {
  type MessageDraft,
  MessageTooLongError,
  sealMessage,
  sealMessageWith,
  type SealRandomness,
} from '../sealMessage'
import { newSeed, sealSeed, xwingPublicKey } from '../xwing'
import { vectorX25519Private } from './envelopeVectorSuite'
import { authorityStore, type MessageParties } from './messageParties'
import { allZero, watchEncrypt, watchSigned } from './subtleWatch'
import { base64url, decimal, type Json, number, record, records, string } from './vectorReader'

/** En-tête d'une enveloppe scellée, relu pour recalculer son AAD et ses info_r. */
function headerOf(sealed: EnvelopeWire): EnvelopeHeader {
  return {
    v: 1,
    suite: MESSAGE_SUITE,
    messageId: sealed.messageId,
    conversationId: sealed.conversationId,
    senderId: sealed.senderId,
    senderCertSerial: fromBase64Url(sealed.senderCertSerial),
  }
}

export function describeMessageSeal(envelope: Json, parties: MessageParties, engine: string): void {
  const message = record(envelope['message'])
  const fields = record(message['fields'])
  const wraps = records(message['wraps'])
  const bobJson =
    records(envelope['recipients']).find(
      (recipient) => string(recipient, 'userId') === parties.bobId,
    ) ?? {}
  const store = authorityStore(parties.authorityPublicKey)

  /** Le brouillon des vecteurs ; l'ordre des destinataires n'importe pas, le scellement les trie. */
  async function draft(changes: Partial<MessageDraft> = {}): Promise<MessageDraft> {
    const { own, bob } = await parties.chosen(store)
    return {
      conversationId: string(fields, 'conversationId'),
      conversationType: number(fields, 'conversationType') === 2 ? 2 : 1,
      senderCertSerial: string(fields, 'senderCertSerial'),
      sentAt: decimal(fields, 'sentAt'),
      senderSeq: decimal(fields, 'senderSeq'),
      groupSeq: decimal(fields, 'groupSeq'),
      body: string(fields, 'body'),
      recipients: [own, bob],
      ...changes,
    }
  }

  /** L'aléa des vecteurs, en copies neuves : le scellement remet sa CEK à zéro. */
  function vectorRandomness(): SealRandomness {
    const messageId = string(fields, 'messageId').replaceAll('-', '')
    return {
      messageIdRandom: Uint8Array.from({ length: 10 }, (_, index) =>
        Number.parseInt(messageId.slice(12 + 2 * index, 14 + 2 * index), 16),
      ),
      salt: base64url(fields, 'salt'),
      cek: base64url(message, 'cek'),
      nonce: base64url(message, 'nonce'),
      ephemeral: (recipientId: string) => {
        const wrap = wraps.find((candidate) => string(candidate, 'recipientId') === recipientId)
        return wrap === undefined ? undefined : base64url(wrap, 'ikmE')
      },
    }
  }

  /** La CEK et le SignedPayload d'une enveloppe, ouverts avec la clé privée de Bob, comme par un destinataire. */
  async function readAsBob(
    sealed: EnvelopeWire,
  ): Promise<{ readonly cek: Uint8Array; readonly payload: SignedPayloadFields }> {
    const wrap = sealed.wraps.find((candidate) => candidate.recipientId === parties.bobId)
    if (wrap === undefined) throw new Error('encapsulation de Bob attendue')
    const header = headerOf(sealed)
    const aad = encodeMessageAad(header)
    const cek = await openCek(
      {
        kem: KEM,
        privateKey: await vectorX25519Private(base64url(bobJson, 'ekPrivate')),
        publicKey: base64url(bobJson, 'ekPublic'),
      },
      fromBase64Url(wrap.enc),
      fromBase64Url(wrap.wrappedCek),
      encodeWrapInfo(header, wrap.recipientId, fromBase64Url(wrap.ekId)),
      aad,
    )
    const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
    const plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(sealed.nonce), additionalData: aad },
        key,
        fromBase64Url(sealed.ciphertext),
      ),
    )
    const length = new DataView(plaintext.buffer).getUint32(0)
    return { cek, payload: decodeSignedPayload(plaintext.subarray(4, 4 + length)) }
  }

  describe(`CDC 7.5 : scellement d'un message (${engine})`, () => {
    it('QA-02 : l’aléa des vecteurs reproduit l’enveloppe à l’octet près, encapsulations comprises', async () => {
      expect(
        await sealMessageWith(await parties.senderKeyring(), await draft(), vectorRandomness()),
      ).toEqual(record(envelope['envelope']))
    })

    it('CDC 7.5, étape 8 : la CEK est remise à zéro une fois encapsulée', async () => {
      const randomness = vectorRandomness()

      await sealMessageWith(await parties.senderKeyring(), await draft(), randomness)

      expect(randomness.cek.every((byte) => byte === 0)).toBe(true)
    })

    it('CDC 7.5, étape 8 : SignedPayload, Plaintext et chaque copie de la CEK sont remis à zéro après le scellement', async () => {
      const keyring = await parties.senderKeyring()
      const vector = await draft()
      const [encrypted, signed] = [watchEncrypt(), watchSigned()]
      try {
        await sealMessage(keyring, vector)
      } finally {
        encrypted.restore()
        signed.restore()
      }

      // Plaintext, puis la CEK de chacun des deux destinataires ; SignedPayload, signé par l'IK.
      expect(encrypted.seen).toHaveLength(3)
      expect(signed.seen).toHaveLength(1)
      expect(allZero([...encrypted.seen, ...signed.seen])).toBe(true)
    })

    it('CDC 7.5 : messageId est un UUIDv7 à sentAt ; deux scellements tirent un sel, une CEK et un nonce neufs', async () => {
      const keyring = await parties.senderKeyring()
      const vector = await draft()
      const [one, two] = [await sealMessage(keyring, vector), await sealMessage(keyring, vector)]
      const hex = one.messageId.replaceAll('-', '')

      expect(Number.parseInt(hex.slice(0, 12), 16)).toBe(vector.sentAt)
      expect(hex[12]).toBe('7')
      expect(['8', '9', 'a', 'b']).toContain(hex[16])
      expect(two.messageId).not.toBe(one.messageId)
      expect(two.nonce).not.toBe(one.nonce)
      const [readOne, readTwo] = [await readAsBob(one), await readAsBob(two)]
      expect(readTwo.cek).not.toEqual(readOne.cek)
      expect(readTwo.payload.salt).not.toEqual(readOne.payload.salt)
      expect(readOne.payload.recipientIds).toEqual([parties.bobId, parties.senderId])
    })

    it('CDC 7.3, ADR 0030 (point 6) : 4 000 points de code, émojis compris, passent ; 4 001 sont refusés ; le corps est mis en NFC', async () => {
      const keyring = await parties.senderKeyring()

      const sealed = await sealMessage(keyring, await draft({ body: `${'🦭'.repeat(3999)}é` }))
      expect((await readAsBob(sealed)).payload.body).toBe(`${'🦭'.repeat(3999)}é`)
      await expect(
        sealMessage(keyring, await draft({ body: '🦭'.repeat(4001) })),
      ).rejects.toBeInstanceOf(MessageTooLongError)
    })

    it('CDC 7.3, ADR 0030 (point 4) : l’enveloppe porte ses identifiants en minuscules, quelle que soit leur casse donnée', async () => {
      const sender = await parties.senderKeyring()
      const shouting = createKeyring(
        { ...sender, userId: sender.userId.toUpperCase() },
        keyringSecrets(sender),
      )
      const conversationId = string(fields, 'conversationId')

      const sealed = await sealMessage(
        shouting,
        await draft({ conversationId: conversationId.toUpperCase() }),
      )

      expect(sealed.senderId).toBe(parties.senderId)
      expect(sealed.conversationId).toBe(conversationId)
      expect((await readAsBob(sealed)).payload.senderId).toBe(parties.senderId)
    })

    it('CDC 7.4 : un destinataire en double, l’émetteur absent ou plus de 50 destinataires sont refusés', async () => {
      const keyring = await parties.senderKeyring()
      const { own, bob } = await parties.chosen(store)

      for (const [list, rule] of [
        [[own, bob, bob], 'CDC 7.4 : un destinataire en double'],
        [[bob], 'CDC 7.4 : l’émetteur figure parmi les destinataires'],
        [[own, ...Array.from({ length: 50 }, () => bob)], 'MSG-21 : 50 destinataires au plus'],
      ] as const) {
        await expect(sealMessage(keyring, await draft({ recipients: list }))).rejects.toThrow(
          new TypeError(rule),
        )
      }
    })

    it('KEY-20, ADR 0030 (point 8) : une sous-clé construite à la main, sans chooseSubkey, n’est pas scellée', async () => {
      const { own, bob } = await parties.chosen(store)
      const forged: ChosenSubkey = {
        recipientId: bob.recipientId,
        certSerial: Uint8Array.from(bob.certSerial),
        ikPublic: Uint8Array.from(bob.ikPublic),
        notBefore: 0,
        ekId: Uint8Array.from(bob.ekId),
        ekPublic: Uint8Array.from(bob.ekPublic),
      }

      await expect(
        sealMessage(await parties.senderKeyring(), await draft({ recipients: [own, forged] })),
      ).rejects.toBeInstanceOf(TypeError)
    })

    it('KEY-20, ADR 0030 (point 8) : modifier une sous-clé choisie ne change rien, le scellement suit la copie vérifiée', async () => {
      const { own, bob } = await parties.chosen(store)
      bob.ekPublic.fill(0)

      const sealed = await sealMessage(
        await parties.senderKeyring(),
        await draft({ recipients: [own, bob] }),
      )

      expect((await readAsBob(sealed)).payload.body).toBe(string(fields, 'body'))
    })

    it('KEY-22, RFC 9180 (7.1.4) : une sous-clé d’ordre faible, pourtant bien liée, n’est pas scellée', async () => {
      const weak = await parties.bobKeyring(new Uint8Array(32))
      const bob = await chooseSubkey(
        store,
        await parties.servedKeys(weak),
        parties.bobId,
        decimal(fields, 'sentAt'),
      )
      const { own } = await parties.chosen(store)

      await expect(
        sealMessage(await parties.senderKeyring(), await draft({ recipients: [own, bob] })),
      ).rejects.toBeInstanceOf(HpkeSealError)
    })

    it('MSG-01, PROTOCOL.md 6.2 : un senderSeq nul ou un groupSeq non nul en direct ne scellent rien', async () => {
      const keyring = await parties.senderKeyring()

      for (const changes of [{ senderSeq: 0 }, { groupSeq: 1 }]) {
        await expect(sealMessage(keyring, await draft(changes))).rejects.toBeInstanceOf(
          MessageFormatError,
        )
      }
    })

    it('KEY-20 : une sous-clé choisie ne scelle plus une fois expirée, ni avec un certificat expiré', async () => {
      const keyring = await parties.senderKeyring()
      const sentAt = decimal(fields, 'sentAt')
      const bobRing = await parties.bobKeyring()
      const { own, bob } = await parties.chosen(store, sentAt)
      // Le certificat de Bob émis 396 jours plus tôt expire le lendemain, bien avant sa sous-clé.
      const keys = await parties.servedKeys(bobRing)
      const ageing = await chooseSubkey(
        store,
        {
          ...keys,
          certificate: await parties.signedByCa({
            ...keys.certificate,
            notBefore: keys.certificate.notBefore - 396 * 86_400_000,
            notAfter: keys.certificate.notBefore + 86_400_000,
          }),
        },
        parties.bobId,
        sentAt,
      )

      for (const [recipients, later, reason] of [
        [[own, bob], sentAt + 50 * 86_400_000, 'none'],
        [[own, ageing], sentAt + 2 * 86_400_000, 'certificate'],
      ] as const) {
        const error: unknown = await sealMessage(
          keyring,
          await draft({ recipients, sentAt: later }),
        ).then(
          () => undefined,
          (thrown: unknown) => thrown,
        )
        expect(error).toBeInstanceOf(SubkeyUnavailableError)
        expect(error instanceof SubkeyUnavailableError ? error.reason : undefined).toBe(reason)
      }
    })

    it('CDC 7.3 : un type de conversation hors de 1 et 2 ne scelle rien', async () => {
      const keyring = await parties.senderKeyring()
      // Hors du type de MessageDraft, comme pourrait l'écrire un appelant non typé.
      for (const conversationType of [0, 3]) {
        await expect(
          sealMessage(keyring, await draft({ conversationType: conversationType as 1 })),
        ).rejects.toBeInstanceOf(MessageFormatError)
      }
    })

    it('CDC 7.5, RFC 9562 : un sentAt hors des 48 bits d’un UUIDv7, ou un aléa de 9 octets, ne scellent rien', async () => {
      const keyring = await parties.senderKeyring()

      await expect(sealMessage(keyring, await draft({ sentAt: 2 ** 48 }))).rejects.toBeInstanceOf(
        MessageFormatError,
      )
      await expect(
        sealMessageWith(keyring, await draft(), {
          ...vectorRandomness(),
          messageIdRandom: new Uint8Array(9),
        }),
      ).rejects.toBeInstanceOf(RangeError)
    })
  })

  /** MSG-50 : le trousseau donné, plus une sous-clé X-Wing créée juste avant sentAt, graine scellée comme sur l'appareil. */
  async function withXWing(keyring: Keyring): Promise<Keyring> {
    const secrets = keyringSecrets(keyring)
    const seed = newSeed()
    const createdAt = decimal(fields, 'sentAt') - 60_000
    try {
      return createKeyring(
        {
          ...keyring,
          subkeys: [
            ...keyring.subkeys,
            {
              ekId: crypto.getRandomValues(new Uint8Array(16)),
              kem: XWING_KEM,
              publicKey: await xwingPublicKey(seed),
              createdAt,
              expiresAt: createdAt + SUBKEY_VALIDITY_MS,
            },
          ],
        },
        { ...secrets, subkeyKeys: [...secrets.subkeyKeys, await sealSeed(secrets.seedKey, seed)] },
      )
    } finally {
      seed.fill(0)
    }
  }

  /** Scelle de l'émetteur `sender` vers `bob`, chacun choisi par chooseSubkey, puis l'ouvre comme Bob. */
  async function sealAndRead(sender: Keyring, bob: Keyring) {
    const now = decimal(fields, 'sentAt')
    const sealed = await sealMessage(
      sender,
      await draft({
        recipients: [
          await chooseSubkey(store, await parties.servedKeys(sender), parties.senderId, now),
          await chooseSubkey(store, await parties.servedKeys(bob), parties.bobId, now),
        ],
      }),
    )
    const opened = await openMessage(store, bob, sealed, {
      senderCertificate: parties.senderCertificate,
      receivedAt: parties.receivedAt,
      senderRevokedAt: null,
    })
    return { sealed, opened }
  }

  describe(`MSG-50 : choix de la suite au scellement (${engine})`, () => {
    it('MSG-50, PROTOCOL.md 6.3 : si chacun, émetteur compris, a une sous-clé X-Wing valide, le message part en X-Wing', async () => {
      const { sealed, opened } = await sealAndRead(
        await withXWing(await parties.senderKeyring()),
        await withXWing(await parties.bobKeyring()),
      )

      expect(sealed.suite).toBe(XWING_SUITE)
      expect(sealed.wraps.map((wrap) => fromBase64Url(wrap.enc).length)).toEqual([1120, 1120])
      expect(opened.status).toBe('verified')
    })

    it('MSG-50, PROTOCOL.md 6.3 : un groupe mixte, où Bob n’a qu’une sous-clé X25519, part en X25519 pour tous', async () => {
      const sender = await withXWing(await parties.senderKeyring())
      const { sealed, opened } = await sealAndRead(sender, await parties.bobKeyring())
      const senderX25519 = sender.subkeys.find((subkey) => subkey.kem === KEM)

      expect(sealed.suite).toBe(MESSAGE_SUITE)
      expect(sealed.wraps.map((wrap) => fromBase64Url(wrap.enc).length)).toEqual([32, 32])
      expect(sealed.wraps.find((wrap) => wrap.recipientId === parties.senderId)?.ekId).toBe(
        senderX25519 === undefined ? undefined : toBase64Url(senderX25519.ekId),
      )
      expect(opened.status).toBe('verified')
    })

    it('MSG-50, PROTOCOL.md 6.3 : sans sous-clé X25519, un membre d’un groupe mixte rend la clé indisponible', async () => {
      const sender = await withXWing(await parties.senderKeyring())
      const now = decimal(fields, 'sentAt')
      const xwingOnly = await parties.servedKeys(
        sender,
        sender.subkeys.filter((subkey) => subkey.kem === XWING_KEM).map((subkey) => subkey.ekId),
      )

      await expect(
        sealMessage(
          sender,
          await draft({
            recipients: [
              await chooseSubkey(store, xwingOnly, parties.senderId, now),
              await chooseSubkey(
                store,
                await parties.servedKeys(await parties.bobKeyring()),
                parties.bobId,
                now,
              ),
            ],
          }),
        ),
      ).rejects.toMatchObject({ reason: 'none' })
    })
  })
}
