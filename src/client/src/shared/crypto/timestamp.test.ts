import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url, toBase64Url } from './base64url'
import { verifyEd25519 } from './ed25519'
import type { EnvelopeWire } from './messageFormat'
import { encodeTimestampToken, type ServedTimestampToken, verifyTimestampToken } from './timestamp'
import { cases, forgeries, publicKeyOf, timestampFields } from './testing/nonRepudiationVectors'
import { base64url, record, string } from './testing/vectorReader'

const document = record(
  JSON.parse(
    readFileSync(
      new URL('../../../../protocol/vectors/non-repudiation.json', import.meta.url),
      'utf8',
    ),
  ),
)

describe('NR-03 : jeton d’horodatage (PROTOCOL.md, ADR 0049)', () => {
  it.each(
    cases(document, 'timestampTokens').map((vector) => [string(vector, 'name'), vector] as const),
  )('QA-02 : %s, encodé à l’octet près et signé', async (_name, vector) => {
    const encoded = encodeTimestampToken(timestampFields(record(vector.fields)))

    expect(encoded).toEqual(base64url(vector, 'encoded'))
    expect(
      await verifyEd25519(
        publicKeyOf(document, string(vector, 'signer')),
        encoded,
        base64url(vector, 'signature'),
      ),
    ).toBe(true)
  })

  it.each(
    forgeries(document, 'timestampToken').map(
      (forgery) => [string(forgery, 'name'), forgery] as const,
    ),
  )('QA-04 : %s, refusé', async (_name, forgery) => {
    const encoded = encodeTimestampToken(timestampFields(record(forgery.fields)))

    expect(
      await verifyEd25519(
        publicKeyOf(document, string(forgery, 'verifier')),
        encoded,
        fromBase64Url(string(forgery, 'signature')),
      ),
    ).toBe(false)
  })
})

describe('NR-03 : vérification du jeton d’horodatage (ADR 0049, décision 4)', () => {
  const vector = cases(document, 'timestampTokens')[0] ?? {}
  const fields = record(vector.fields)
  const authority = publicKeyOf(document, 'ca')
  const message = record(document.message)
  const envelope = message.envelope as EnvelopeWire
  const served: ServedTimestampToken = {
    messageId: string(fields, 'messageId'),
    conversationId: string(fields, 'conversationId'),
    senderId: string(fields, 'senderId'),
    envelopeHash: string(fields, 'envelopeHash'),
    serverReceivedAt: Number(string(fields, 'serverReceivedAt')),
    serverSeq: Number(string(fields, 'serverSeq')),
    signature: string(vector, 'signature'),
  }
  const expected = {
    envelope,
    serverReceivedAt: served.serverReceivedAt,
    serverSeq: served.serverSeq,
  }

  it('NR-03 : le jeton signé par l’Autorité, aux champs du message, est accepté', async () => {
    expect(await verifyTimestampToken(served, authority, expected)).toBe(true)
  })

  it.each<[string, (token: ServedTimestampToken) => ServedTimestampToken]>([
    [
      'une signature d’une autre clé',
      (token) => ({ ...token, signature: string(vector, 'encoded').slice(0, 86) }),
    ],
    ['un serverSeq avancé', (token) => ({ ...token, serverSeq: token.serverSeq + 1 })],
    [
      'un serverReceivedAt avancé',
      (token) => ({ ...token, serverReceivedAt: token.serverReceivedAt + 1 }),
    ],
    ['un autre messageId', (token) => ({ ...token, messageId: token.conversationId })],
    ['une empreinte illisible', (token) => ({ ...token, envelopeHash: '!' })],
  ])('NR-03 : %s, refusé', async (_name, change) => {
    expect(await verifyTimestampToken(change(served), authority, expected)).toBe(false)
  })

  it('NR-03 : un jeton d’un autre serverSeq ou d’une autre date que le message est refusé', async () => {
    expect(
      await verifyTimestampToken(served, authority, {
        ...expected,
        serverSeq: served.serverSeq + 1,
      }),
    ).toBe(false)
    expect(
      await verifyTimestampToken(served, authority, {
        ...expected,
        serverReceivedAt: served.serverReceivedAt - 1,
      }),
    ).toBe(false)
  })

  it('NR-03 : une enveloppe modifiée ne correspond plus à l’empreinte signée', async () => {
    const ciphertext = fromBase64Url(envelope.ciphertext)
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 1
    const altered = { ...envelope, ciphertext: toBase64Url(ciphertext) }

    expect(await verifyTimestampToken(served, authority, { ...expected, envelope: altered })).toBe(
      false,
    )
  })
})
