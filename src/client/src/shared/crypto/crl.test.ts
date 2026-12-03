import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { verifyEd25519 } from './ed25519'
import { encodeCrl, type ServedCrl, verifyCrl } from './crl'
import { cases, crlFields, forgeries, publicKeyOf } from './testing/nonRepudiationVectors'
import { base64url, record, records, string } from './testing/vectorReader'

const document = record(
  JSON.parse(
    readFileSync(
      new URL('../../../../protocol/vectors/non-repudiation.json', import.meta.url),
      'utf8',
    ),
  ),
)

describe('KEY-13 : liste de révocation (PROTOCOL.md, ADR 0049)', () => {
  it.each(cases(document, 'crls').map((vector) => [string(vector, 'name'), vector] as const))(
    'QA-02 : %s, encodé à l’octet près et signé',
    async (_name, vector) => {
      const encoded = encodeCrl(crlFields(record(vector.fields)))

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

  it.each(forgeries(document, 'crl').map((forgery) => [string(forgery, 'name'), forgery] as const))(
    'QA-04 : %s, refusé',
    async (_name, forgery) => {
      const encoded = encodeCrl(crlFields(record(forgery.fields)))

      expect(
        await verifyEd25519(
          publicKeyOf(document, string(forgery, 'verifier')),
          encoded,
          fromBase64Url(string(forgery, 'signature')),
        ),
      ).toBe(false)
    },
  )
})

describe('KEY-13 : ordre des entrées', () => {
  it('KEY-13 : l’ordre des entrées reçues ne change pas les octets signés', () => {
    const fields = crlFields(record(cases(document, 'crls')[1]?.fields))

    expect(encodeCrl({ ...fields, revoked: [...fields.revoked].reverse() })).toEqual(
      encodeCrl(fields),
    )
  })
})

describe('KEY-13 : vérification de la liste de révocation (ADR 0049, décision 8)', () => {
  const vector = cases(document, 'crls')[1] ?? {}
  const fields = record(vector.fields)
  const authority = publicKeyOf(document, 'ca')
  const served: ServedCrl = {
    issuedAt: Number(string(fields, 'issuedAt')),
    nextUpdate: Number(string(fields, 'nextUpdate')),
    revoked: records(fields.revoked).map((entry) => ({
      serial: string(entry, 'serial'),
      revokedAt: Number(string(entry, 'revokedAt')),
      reason: Number(entry.reason),
    })),
    signature: string(vector, 'signature'),
  }

  it('KEY-13 : la CRL signée par l’Autorité rend la date de révocation de chaque numéro', async () => {
    const crl = await verifyCrl(served, authority)

    expect(crl?.nextUpdate).toBe(served.nextUpdate)
    for (const entry of served.revoked) {
      expect(crl?.revokedAt(entry.serial)).toBe(entry.revokedAt)
    }
    expect(crl?.revokedAt('AAAAAAAAAAAAAAAAAAAAAA')).toBeUndefined()
  })

  it.each<[string, (crl: ServedCrl) => ServedCrl]>([
    ['une entrée retirée', (crl) => ({ ...crl, revoked: crl.revoked.slice(1) })],
    ['nextUpdate prolongé', (crl) => ({ ...crl, nextUpdate: crl.nextUpdate + 3_600_000 })],
    ['une signature illisible', (crl) => ({ ...crl, signature: '!' })],
    [
      'un numéro de série illisible',
      (crl) => ({ ...crl, revoked: [{ serial: '!', revokedAt: 1, reason: 4 }] }),
    ],
  ])('KEY-13 : %s, refusée', async (_name, change) => {
    expect(await verifyCrl(change(served), authority)).toBeUndefined()
  })
})
