import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url, toBase64Url } from './base64url'
import { verifyEd25519 } from './ed25519'
import type { EnvelopeWire } from './messageFormat'
import { encodeTimestampToken, verifyTimestampToken } from './timestamp'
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
  const receivedAt = Number(string(fields, 'serverReceivedAt'))
  // Tel que le serveur le sert : heure en ISO 8601 à la milliseconde.
  const served = {
    messageId: string(fields, 'messageId'),
    conversationId: string(fields, 'conversationId'),
    senderId: string(fields, 'senderId'),
    envelopeHash: string(fields, 'envelopeHash'),
    serverReceivedAt: new Date(receivedAt).toISOString(),
    serverSeq: Number(string(fields, 'serverSeq')),
    signature: string(vector, 'signature'),
  }
  type Served = typeof served
  const expected = { envelope, serverReceivedAt: receivedAt, serverSeq: served.serverSeq }

  it('NR-03 : le jeton signé par l’Autorité, aux champs du message, est accepté', async () => {
    expect(await verifyTimestampToken(served, authority, expected)).toBe(true)
  })

  it.each<[string, (token: Served) => unknown]>([
    [
      'une signature d’une autre clé',
      (token) => ({ ...token, signature: string(vector, 'encoded').slice(0, 86) }),
    ],
    ['un serverSeq avancé', (token) => ({ ...token, serverSeq: token.serverSeq + 1 })],
    [
      'un serverReceivedAt avancé',
      (token) => ({ ...token, serverReceivedAt: new Date(receivedAt + 1).toISOString() }),
    ],
    ['un jeton absent', () => undefined],
    ['un champ en trop', (token) => ({ ...token, extra: 1 })],
    [
      'une heure plus fine que la milliseconde',
      (token) => ({ ...token, serverReceivedAt: '2026-11-06T10:00:00.000001Z' }),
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
        serverReceivedAt: receivedAt - 1,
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

describe('NR-03 : heure servie sans fraction', () => {
  it('NR-03 : une arrivée pile à la seconde, servie « …:00Z » comme Java l’écrit, est acceptée', async () => {
    const authority = publicKeyOf(document, 'ca')
    const envelope = record(document.message).envelope as EnvelopeWire
    const fields = {
      messageId: envelope.messageId,
      conversationId: envelope.conversationId,
      senderId: envelope.senderId,
      envelopeHash: string(record(document.message), 'envelopeHash'),
      serverReceivedAt: 1_794_009_600_000,
      serverSeq: 3,
    }
    const encoded = encodeTimestampToken({
      ...fields,
      envelopeHash: fromBase64Url(fields.envelopeHash),
    })
    const { privateKey } = await caKeys()
    const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', privateKey, encoded))
    const served = {
      ...fields,
      serverReceivedAt: '2026-11-07T00:00:00Z',
      signature: toBase64Url(signature),
    }

    expect(new Date(fields.serverReceivedAt).toISOString()).toBe('2026-11-07T00:00:00.000Z')
    expect(
      await verifyTimestampToken(served, authority, {
        envelope,
        serverReceivedAt: fields.serverReceivedAt,
        serverSeq: 3,
      }),
    ).toBe(true)
  })
})

/** La paire de l'Autorité des vecteurs, importée depuis sa graine (PKCS#8 Ed25519 : préfixe fixe et 32 octets). */
async function caKeys(): Promise<{ privateKey: CryptoKey }> {
  const seed = fromBase64Url(string(record(record(document.keys).ca), 'seed'))
  const prefix = Uint8Array.from([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
  ])
  const pkcs8 = new Uint8Array(prefix.length + seed.length)
  pkcs8.set(prefix)
  pkcs8.set(seed, prefix.length)
  return { privateKey: await crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', false, ['sign']) }
}
