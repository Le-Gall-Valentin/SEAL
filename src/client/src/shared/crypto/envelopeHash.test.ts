import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url, toBase64Url } from './base64url'
import { envelopeHash } from './envelopeHash'
import { MessageFormatError, type EnvelopeWire } from './messageFormat'
import { vectorEnvelope } from './testing/envelopeVectorSuite'
import { record, string } from './testing/vectorReader'

const VECTORS = new URL('../../../../protocol/vectors/', import.meta.url)
const document = record(JSON.parse(readFileSync(new URL('envelope.json', VECTORS), 'utf8')))
const envelope = vectorEnvelope(record(document.envelope))
const sorting = record(document.envelopeHashSorting)

describe('CDC 9, ADR 0046 (point 2) : empreinte de l’enveloppe visible', () => {
  it('QA-02 : envelopeHash égale celui des vecteurs, calculé aussi par le serveur', async () => {
    expect(toBase64Url(await envelopeHash(envelope))).toBe(string(document, 'envelopeHash'))
  })

  it('CDC 9 : le tri suit l’ordre des octets, non signé : 0x80… vient après 0x7f…', async () => {
    const hash = await envelopeHash(vectorEnvelope(record(sorting.envelope)))

    expect(toBase64Url(hash)).toBe(string(sorting, 'envelopeHash'))
  })

  it('CDC 9 : les encapsulations sont triées par recipientId ; leur ordre dans l’enveloppe ne compte pas', async () => {
    const reversed: EnvelopeWire = { ...envelope, wraps: [...envelope.wraps].reverse() }

    expect(await envelopeHash(reversed)).toEqual(await envelopeHash(envelope))
  })

  it('CDC 9 : un octet du chiffré change l’empreinte', async () => {
    const ciphertext = fromBase64Url(envelope.ciphertext)
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 1

    const altered = await envelopeHash({ ...envelope, ciphertext: toBase64Url(ciphertext) })

    expect(altered).toHaveLength(32)
    expect(altered).not.toEqual(await envelopeHash(envelope))
  })

  it.each<[string, (base: EnvelopeWire) => EnvelopeWire]>([
    ['une version autre que 1', (base) => ({ ...base, v: 2 })],
    ['une version hors d’un octet', (base) => ({ ...base, v: 256 })],
    ['une autre suite', (base) => ({ ...base, suite: 'SEAL2-X25519-A256GCM-ED25519' })],
    [
      'un destinataire en double',
      (base) => ({ ...base, wraps: [...base.wraps, ...base.wraps.slice(0, 1)] }),
    ],
    [
      'un destinataire en double, en majuscules',
      (base) => ({
        ...base,
        wraps: [
          ...base.wraps,
          ...base.wraps
            .slice(0, 1)
            .map((wrap) => ({ ...wrap, recipientId: wrap.recipientId.toUpperCase() })),
        ],
      }),
    ],
    ['un identifiant de message mal formé', (base) => ({ ...base, messageId: 'pas-un-uuid' })],
    ['un chiffré hors de base64url', (base) => ({ ...base, ciphertext: 'a+b/' })],
  ])('CDC 9, échec fermé : refuse %s par MessageFormatError', async (_cas, alter) => {
    await expect(envelopeHash(alter(envelope))).rejects.toBeInstanceOf(MessageFormatError)
  })
})
