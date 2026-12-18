/**
 * QA-02, MSG-50 : rejeu de vectors/xwing.json (PROTOCOL.md 4.4, 5.2 et 6 ; ADR 0060), commun aux tests sous Node et
 * dans Chromium : vecteur officiel du brouillon X-Wing, enveloppe de la suite SEAL1-XWING-A256GCM-ED25519 et ses
 * falsifications, liaison de sous-clé X-Wing, coffre v2 et ses refus. Réservé aux tests.
 */
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from '../base64url'
import { encodeCrockford } from '../crockford'
import { verifyEd25519 } from '../ed25519'
import { envelopeHash } from '../envelopeHash'
import { sealCek } from '../hpke'
import { encodeSubkeyBinding, KEM, XWING_KEM } from '../identity'
import { createKeyring, type Keyring, openVault, serializeKeyring } from '../keyring'
import { type EnvelopeWire, XWING_SUITE } from '../messageFormat'
import { openMessage } from '../openMessage'
import { SUBKEY_VALIDITY_MS } from '../protocol'
import { parseRecoveryKey } from '../recovery'
import { VaultOpenError } from '../vault'
import { newSeedKey, sealSeed, XWING, xwingPublicKey } from '../xwing'
import { vectorCertificate, vectorX25519Private } from './envelopeVectorSuite'
import { authorityStore } from './messageParties'
import { vaultPayload } from './vaultVectorSuite'
import { base64url, decimal, hex, type Json, number, record, records, string } from './vectorReader'

/** Une clé de récupération des vecteurs, donnée en base64url de ses 20 octets. */
function recoveryKeyOf(json: Json) {
  return parseRecoveryKey(encodeCrockford(base64url(json, 'recoveryKey')))
}

export function describeXWingVectors(
  xwing: Json,
  envelopeVectors: Json,
  identity: Json,
  engine: string,
): void {
  const draft = record(xwing['draft'])
  const sender = record(xwing['sender'])
  const senderId = string(sender, 'userId')
  const recipients = records(xwing['recipients'])
  const bob = recipients.find((recipient) => string(recipient, 'userId') !== senderId) ?? {}
  const bobId = string(bob, 'userId')
  const bobX25519 =
    records(envelopeVectors['recipients']).find(
      (recipient) => string(recipient, 'userId') === bobId,
    ) ?? {}
  const message = record(xwing['message'])
  const envelope = record(message['envelope']) as unknown as EnvelopeWire
  const authorityPublicKey = base64url(record(record(identity['keys'])['ca']), 'publicKey')

  /** Le trousseau de Bob : sa sous-clé X25519 d'envelope.json et sa graine X-Wing, scellée comme sur l'appareil. */
  async function bobKeyring(): Promise<Keyring> {
    const seed = base64url(bob, 'seed')
    const seedKey = await newSeedKey()
    const identityKey = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
      'sign',
      'verify',
    ])
    const createdAt = decimal(message, 'serverReceivedAt') - 86_400_000
    return createKeyring(
      {
        userId: bobId,
        identityPublicKey: new Uint8Array(
          await crypto.subtle.exportKey('raw', identityKey.publicKey),
        ),
        subkeys: [
          {
            ekId: base64url(bobX25519, 'ekId'),
            kem: KEM,
            publicKey: base64url(bobX25519, 'ekPublic'),
            createdAt,
            expiresAt: createdAt + SUBKEY_VALIDITY_MS,
          },
          {
            ekId: base64url(bob, 'ekId'),
            kem: XWING_KEM,
            publicKey: base64url(bob, 'ekPublic'),
            createdAt,
            expiresAt: createdAt + SUBKEY_VALIDITY_MS,
          },
        ],
        createdAt,
      },
      {
        identityKey: identityKey.privateKey,
        subkeyKeys: [
          await vectorX25519Private(base64url(bobX25519, 'ekPrivate')),
          await sealSeed(seedKey, seed),
        ],
        vdk: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
          'encrypt',
          'decrypt',
        ]),
        seedKey,
      },
    )
  }

  async function read(forged: unknown) {
    return openMessage(authorityStore(authorityPublicKey), await bobKeyring(), forged, {
      senderCertificate: vectorCertificate(record(sender['certificate'])),
      receivedAt: decimal(message, 'serverReceivedAt'),
      senderRevokedAt: null,
    })
  }

  describe(`MSG-50 : X-Wing, vecteurs de xwing.json (${engine})`, () => {
    it('MSG-50 : la bibliothèque reproduit le premier vecteur du brouillon X-Wing (clé publique, encapsulation, secret)', async () => {
      const pair = await XWING.generateKeyPairDerand(hex(draft, 'seed'))
      const publicKey = new Uint8Array(await XWING.serializePublicKey(pair.publicKey))
      const { enc, sharedSecret } = await XWING.encap({
        recipientPublicKey: pair.publicKey,
        ekm: hex(draft, 'eseed'),
      })
      const decapsulated = await XWING.decap({ enc: hex(draft, 'ct'), recipientKey: pair })

      expect(publicKey).toEqual(hex(draft, 'pk'))
      expect(new Uint8Array(enc)).toEqual(hex(draft, 'ct'))
      expect(new Uint8Array(sharedSecret)).toEqual(hex(draft, 'ss'))
      expect(new Uint8Array(decapsulated)).toEqual(hex(draft, 'ss'))
    })

    it('MSG-50, PROTOCOL.md 4.4 : la clé publique de 1 216 octets de chaque destinataire dérive de sa graine', async () => {
      for (const recipient of recipients) {
        expect(await xwingPublicKey(base64url(recipient, 'seed'))).toEqual(
          base64url(recipient, 'ekPublic'),
        )
      }
    })

    it('MSG-50 : sealCek reproduit chaque encapsulation du vecteur à partir de son aléa (eseed)', async () => {
      const infos = record(message['infos'])
      const eseeds = record(message['eseeds'])
      for (const wrap of envelope.wraps) {
        const recipient =
          recipients.find((candidate) => string(candidate, 'userId') === wrap.recipientId) ?? {}
        expect(
          await sealCek(
            XWING_KEM,
            base64url(recipient, 'ekPublic'),
            base64url(infos, wrap.recipientId),
            base64url(message, 'aad'),
            base64url(message, 'cek'),
            fromBase64Url(string(eseeds, wrap.recipientId)),
          ),
        ).toEqual({ enc: fromBase64Url(wrap.enc), wrappedCek: fromBase64Url(wrap.wrappedCek) })
      }
    })

    it('MSG-50, MSG-51 : Bob ouvre l’enveloppe X-Wing avec sa graine ; la signature reste Ed25519 et le corps est vérifié', async () => {
      const opened = await read(envelope)

      expect(envelope.suite).toBe(XWING_SUITE)
      expect(opened.status).toBe('verified')
      expect('message' in opened ? opened.message.body : undefined).toBe(string(message, 'body'))
    })

    it('MSG-51 : sous la suite X-Wing, la signature du message reste une Ed25519 de 64 octets, vérifiée par l’IK', async () => {
      const signature = base64url(message, 'signature')
      const signedPayload = base64url(message, 'signedPayload')

      expect(XWING_SUITE.endsWith('-ED25519')).toBe(true)
      expect(signature).toHaveLength(64)
      await expect(
        verifyEd25519(base64url(sender, 'ikPublic'), signedPayload, signature),
      ).resolves.toBe(true)
    })

    it('NR-02, MSG-50 : l’empreinte de l’enveloppe couvre la suite X-Wing', async () => {
      expect(await envelopeHash(envelope)).toEqual(base64url(message, 'envelopeHash'))
    })

    it('MSG-50 : chaque falsification du vecteur reçoit son statut', async () => {
      for (const forgery of records(xwing['forgeries'])) {
        const opened = await read(forgery['envelope'])
        expect(opened.status, string(forgery, 'name')).toBe(string(forgery, 'status'))
      }
    })

    it('MSG-50, PROTOCOL.md 6.5 étape 5 : une suite signée différente de celle de l’enveloppe est refusée', async () => {
      const forgeries = records(xwing['signedForgeries'])
      expect(forgeries.length).toBeGreaterThan(0)
      for (const forgery of forgeries) {
        const opened = await read(forgery['envelope'])
        expect(opened.status, string(forgery, 'name')).toBe(string(forgery, 'status'))
      }
    })

    it('KEY-05, MSG-50 : la liaison de sous-clé X-Wing s’encode à l’octet près et IK la signe', async () => {
      const binding = record(xwing['binding'])
      const fields = record(binding['fields'])
      const encoded = encodeSubkeyBinding({
        userId: string(fields, 'userId'),
        certSerial: base64url(fields, 'certSerial'),
        ekId: base64url(fields, 'ekId'),
        kem: XWING_KEM,
        ekPublic: base64url(fields, 'ekPublic'),
        createdAt: decimal(fields, 'createdAt'),
        expiresAt: decimal(fields, 'expiresAt'),
      })

      expect(string(fields, 'kem')).toBe(XWING_KEM)
      expect(encoded).toEqual(base64url(binding, 'encoded'))
      await expect(
        verifyEd25519(base64url(sender, 'ikPublic'), encoded, base64url(binding, 'signature')),
      ).resolves.toBe(true)
    })

    it('MSG-50, PROTOCOL.md 5.2 : le coffre v2 s’ouvre, sa graine redonne la clé publique, et le client le réécrit à l’octet près', async () => {
      const vault = record(xwing['vault'])
      const keyring = record(vault['keyring'])
      const opened = await openVault(
        string(vault, 'userId'),
        vaultPayload(vault['payload']),
        recoveryKeyOf(vault),
      )
      const eks = records(keyring['eks'])

      expect(opened.subkeys.map((subkey) => subkey.kem)).toEqual([KEM, XWING_KEM])
      expect(opened.subkeys[1]?.publicKey).toEqual(
        await xwingPublicKey(base64url(eks[1] ?? {}, 'seed')),
      )
      const [x25519 = {}, xwingEntry = {}] = eks
      expect(
        serializeKeyring({
          userId: string(keyring, 'userId'),
          ik: base64url(keyring, 'ik'),
          eks: [
            {
              ekId: base64url(x25519, 'ekId'),
              kem: KEM,
              pkcs8: base64url(x25519, 'pkcs8'),
              createdAt: number(x25519, 'createdAt'),
              expiresAt: number(x25519, 'expiresAt'),
            },
            {
              ekId: base64url(xwingEntry, 'ekId'),
              kem: XWING_KEM,
              seed: base64url(xwingEntry, 'seed'),
              createdAt: number(xwingEntry, 'createdAt'),
              expiresAt: number(xwingEntry, 'expiresAt'),
            },
          ],
          createdAt: number(keyring, 'createdAt'),
        }),
      ).toEqual(base64url(vault, 'keyringBytes'))
    })

    it('MSG-50, PROTOCOL.md 5.2 : chaque coffre refusé du vecteur l’est à son étage', async () => {
      for (const rejection of records(xwing['vaultRejections'])) {
        const error: unknown = await openVault(
          string(rejection, 'userId'),
          vaultPayload(rejection['payload']),
          recoveryKeyOf(rejection),
        ).catch((caught: unknown) => caught)

        expect(error, string(rejection, 'name')).toBeInstanceOf(VaultOpenError)
        expect(error instanceof VaultOpenError ? error.reason : undefined).toBe(
          string(rejection, 'rejectedBy'),
        )
      }
    })
  })
}
