import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { verifyEd25519 } from './ed25519'
import { encodeReceipt, type ServedReceipt, verifyReceipt } from './receipt'
import { cases, forgeries, publicKeyOf, receiptFields } from './testing/nonRepudiationVectors'
import { base64url, record, string } from './testing/vectorReader'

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
