import { commands } from 'vitest/browser'
import { describe, expect, it } from 'vitest'
import { buildProof, type ProofReceipt } from './proof'
import type { ServedCertificate } from './certificate'
import { authorityStore, messageParties } from './testing/messageParties'
import { record, records } from './testing/vectorReader'

// NR-06 : la preuve de l'émetteur, seul à lire les accusés, pour le message de envelope.json égale vectors/proof.json,
// champ par champ.
const read = async (file: string) =>
  record(JSON.parse(await commands.readFile(`../protocol/vectors/${file}`)))
const proof = await read('proof.json')
const parties = await messageParties(
  await read('envelope.json'),
  await read('vault.json'),
  await read('identity.json'),
)
const token = record(proof.timestampToken)
const servedToken = {
  ...token,
  serverReceivedAt: new Date(Number(token.serverReceivedAt)).toISOString(),
}
const receipts = records(proof.receipts) as unknown as ProofReceipt[]

describe('NR-06 : fichier de preuve (PROTOCOL.md 11, ADR 0049 décisions 14 et 15)', () => {
  it('NR-06 : la preuve de l’émetteur égale vectors/proof.json, accusés de Bob compris, CEK rouverte par son trousseau', async () => {
    const built = JSON.parse(
      await buildProof(authorityStore(parties.authorityPublicKey), await parties.senderKeyring(), {
        envelope: proof.envelope,
        timestampToken: servedToken,
        senderCertificate: proof.senderCertificate as ServedCertificate,
        receipts,
      }),
    ) as Record<string, unknown>

    for (const field of [
      'format',
      'envelope',
      'cek',
      'senderCertificate',
      'caPublicKey',
      'timestampToken',
      'receipts',
    ]) {
      expect(built[field], field).toEqual(proof[field])
    }
    expect(Object.keys(built)).toHaveLength(7)
  })

  it('NR-06 : sans encapsulation pour ce trousseau, aucune preuve (échec fermé)', async () => {
    const envelope = record(proof.envelope)
    const foreign = {
      ...envelope,
      wraps: records(envelope.wraps).filter((wrap) => wrap.recipientId !== parties.bobId),
    }

    await expect(
      buildProof(authorityStore(parties.authorityPublicKey), await parties.bobKeyring(), {
        envelope: foreign,
        timestampToken: servedToken,
        senderCertificate: proof.senderCertificate as ServedCertificate,
        receipts: [],
      }),
    ).rejects.toThrow()
  })

  it('NR-06 : un jeton mal formé refuse la preuve', async () => {
    await expect(
      buildProof(authorityStore(parties.authorityPublicKey), await parties.bobKeyring(), {
        envelope: proof.envelope,
        timestampToken: { ...servedToken, serverSeq: 'trois' },
        senderCertificate: proof.senderCertificate as ServedCertificate,
        receipts: [],
      }),
    ).rejects.toThrow()
  })
})
