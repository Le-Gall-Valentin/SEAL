import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { verifyEd25519 } from './ed25519'
import { encodeReceipt } from './receipt'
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
