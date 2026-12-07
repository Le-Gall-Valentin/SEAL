import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { verifyEd25519 } from './ed25519'
import type { ServedCertificate } from './certificate'
import type { KeyStore } from './keystore'
import { encodeReceipt, type ServedReceipt, verifyReceipt, verifyReceiptFrom } from './receipt'
import { cases, forgeries, publicKeyOf, receiptFields } from './testing/nonRepudiationVectors'
import { base64url, decimal, record, string } from './testing/vectorReader'

const document = record(
  JSON.parse(
    readFileSync(
      new URL('../../../../protocol/vectors/non-repudiation.json', import.meta.url),
      'utf8',
    ),
  ),
)

describe('NR-04 : accusé signé (PROTOCOL.md, ADR 0049)', () => {
  it.each(cases(document, 'receipts').map((vector) => [string(vector, 'name'), vector] as const))(
    'QA-02 : %s, encodé à l’octet près et signé',
    async (_name, vector) => {
      const encoded = encodeReceipt(receiptFields(record(vector.fields)))

      expect(encoded).toEqual(base64url(vector, 'encoded'))
      expect(
        await verifyEd25519(
          publicKeyOf(document, string(vector, 'signer')),
          encoded,
          base64url(vector, 'signature'),
        ),
      ).toBe(true)
    },
  )

  it.each(
    forgeries(document, 'receipt').map((forgery) => [string(forgery, 'name'), forgery] as const),
  )('QA-04 : %s, refusé', async (_name, forgery) => {
    const encoded = encodeReceipt(receiptFields(record(forgery.fields)))

    expect(
      await verifyEd25519(
        publicKeyOf(document, string(forgery, 'verifier')),
        encoded,
        fromBase64Url(string(forgery, 'signature')),
      ),
    ).toBe(false)
  })
})

describe('NR-04 : vérification d’un accusé par l’émetteur (ADR 0049, décision 13)', () => {
  const vector = cases(document, 'receipts')[0] ?? {}
  const fields = record(vector.fields)
  const bob = publicKeyOf(document, 'other')
  const payloadHash = base64url(fields, 'payloadHash')
  const served: ServedReceipt = {
    kind: 1,
    messageId: string(fields, 'messageId'),
    conversationId: string(fields, 'conversationId'),
    recipientId: string(fields, 'recipientId'),
    recipientCertSerial: string(fields, 'recipientCertSerial'),
    payloadHash: string(fields, 'payloadHash'),
    at: Number(string(fields, 'at')),
    signature: string(vector, 'signature'),
  }

  it('NR-04 : l’accusé de Bob se vérifie avec son IK, pour le SignedPayload envoyé', async () => {
    expect(await verifyReceipt(served, bob, payloadHash)).toBe(true)
  })

  it.each<[string, () => Promise<boolean>]>([
    ['pour un autre SignedPayload', () => verifyReceipt(served, bob, new Uint8Array(32))],
    ['avec une autre IK', () => verifyReceipt(served, publicKeyOf(document, 'ca'), payloadHash)],
    ['présenté comme READ', () => verifyReceipt({ ...served, kind: 2 }, bob, payloadHash)],
    ['à signature illisible', () => verifyReceipt({ ...served, signature: '!' }, bob, payloadHash)],
  ])('NR-04 : un accusé %s est refusé', async (_name, verify) => {
    expect(await verify()).toBe(false)
  })
})

describe('NR-04, ADR 0049 (décision 13) : un accusé ne compte qu’avec le certificat vérifié de son signataire', () => {
  const vector = cases(document, 'receipts')[0] ?? {}
  const fields = record(vector.fields)
  const payloadHash = base64url(fields, 'payloadHash')
  // Dates du certificat en chaînes décimales dans les vecteurs (ADR 0006, point 5) : remises en nombres.
  const raw = record(document.recipientCertificate)
  const certificate = {
    ...raw,
    notBefore: decimal(raw, 'notBefore'),
    notAfter: decimal(raw, 'notAfter'),
  } as unknown as ServedCertificate
  const store = {
    loadAuthority: () => Promise.resolve(publicKeyOf(document, 'ca')),
  } as unknown as KeyStore
  const served: ServedReceipt = {
    kind: 1,
    messageId: string(fields, 'messageId'),
    conversationId: string(fields, 'conversationId'),
    recipientId: string(fields, 'recipientId'),
    recipientCertSerial: string(fields, 'recipientCertSerial'),
    payloadHash: string(fields, 'payloadHash'),
    at: Number(string(fields, 'at')),
    signature: string(vector, 'signature'),
  }
  const recipient = {
    certificate,
    revokedAt: null,
  }

  it('NR-04 : certificat de Bob signé par l’Autorité, valable et non révoqué à la date de l’accusé : accepté', async () => {
    // ADR 0049 (décision 22) : la clé qui a signé, à comparer au registre des contacts.
    expect(await verifyReceiptFrom(store, served, recipient, payloadHash)).toEqual({
      certSerial: fromBase64Url(certificate.serial),
      ikPublic: fromBase64Url(certificate.ikPublic),
      notBefore: certificate.notBefore,
    })
  })

  it.each<[string, () => Promise<unknown>]>([
    [
      'révoqué avant l’accusé',
      () =>
        verifyReceiptFrom(store, served, { ...recipient, revokedAt: served.at - 1 }, payloadHash),
    ],
    [
      'd’un autre titulaire',
      () =>
        verifyReceiptFrom(
          store,
          { ...served, recipientId: string(fields, 'messageId') },
          recipient,
          payloadHash,
        ),
    ],
    [
      'd’un autre numéro de série',
      () =>
        verifyReceiptFrom(
          store,
          { ...served, recipientCertSerial: 'AAAAAAAAAAAAAAAAAAAAAA' },
          recipient,
          payloadHash,
        ),
    ],
    [
      'signé par une autre Autorité',
      () =>
        verifyReceiptFrom(
          { loadAuthority: () => Promise.resolve(bobKey()) } as unknown as KeyStore,
          served,
          recipient,
          payloadHash,
        ),
    ],
    [
      'daté hors de la validité',
      () =>
        verifyReceiptFrom(
          store,
          { ...served, at: recipient.certificate.notAfter },
          recipient,
          payloadHash,
        ),
    ],
  ])('NR-04 : un certificat %s refuse l’accusé', async (_name, verify) => {
    expect(await verify()).toBeNull()
  })

  function bobKey(): Uint8Array {
    return publicKeyOf(document, 'other')
  }
})
