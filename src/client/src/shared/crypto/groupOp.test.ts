import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import type { ServedCertificate } from './certificate'
import { verifyEd25519 } from './ed25519'
import {
  encodeGroupOp,
  GroupOpFormatError,
  groupOpHash,
  type ServedGroupOp,
  servedGroupOpHash,
  verifyGroupOpFrom,
} from './groupOp'
import type { KeyStore } from './keystore'
import { actorKeyOf, groupForgeries, groupMembers, groupOpFields } from './testing/groupOpVectors'
import { base64url, decimal, record, records, string, strings } from './testing/vectorReader'

const document = record(
  JSON.parse(
    readFileSync(new URL('../../../../protocol/vectors/group-ops.json', import.meta.url), 'utf8'),
  ),
)

describe('GRP-10 : opération de groupe signée (PROTOCOL.md 12, ADR 0051)', () => {
  it.each(records(document.chain).map((vector) => [string(vector, 'name'), vector] as const))(
    'QA-02 : %s, encodée à l’octet près, avec son opHash, et signée par son acteur',
    async (_name, vector) => {
      const fields = record(vector.fields)
      const encoded = encodeGroupOp(groupOpFields(fields))

      expect(encoded).toEqual(base64url(vector, 'encoded'))
      expect(await groupOpHash(groupOpFields(fields))).toEqual(base64url(vector, 'opHash'))
      expect(
        await verifyEd25519(actorKeyOf(document, fields), encoded, base64url(vector, 'signature')),
      ).toBe(true)
    },
  )

  it.each(
    groupForgeries(document, 'shape').map((forgery) => [string(forgery, 'name'), forgery] as const),
  )('QA-04 : %s, refusée à l’encodage', (_name, forgery) => {
    expect(() => encodeGroupOp(groupOpFields(record(forgery.fields)))).toThrow(GroupOpFormatError)
  })

  it.each(
    groupForgeries(document, 'signature').map(
      (forgery) => [string(forgery, 'name'), forgery] as const,
    ),
  )('QA-04 : %s, ne se vérifie pas', async (_name, forgery) => {
    const fields = record(forgery.fields)
    expect(
      await verifyEd25519(
        actorKeyOf(document, fields),
        encodeGroupOp(groupOpFields(fields)),
        base64url(forgery, 'signature'),
      ),
    ).toBe(false)
  })

  it('GRP-12 : l’opHash d’une opération servie, en base64url, est celui des vecteurs', async () => {
    const vector = record(records(document.chain)[2])
    const fields = groupOpFields(record(vector.fields))

    expect(
      await servedGroupOpHash({
        ...fields,
        prevHash: string(record(vector.fields), 'prevHash'),
        actorCertSerial: string(record(vector.fields), 'actorCertSerial'),
        signature: string(vector, 'signature'),
      }),
    ).toBe(string(vector, 'opHash'))
  })

  it('GRP-10 : seq 1 pour CREATE seul, prevHash de 32 octets, nom selon le type', () => {
    const leave = groupOpFields(record(records(document.chain)[5]?.fields))

    expect(() => encodeGroupOp({ ...leave, seq: 1 })).toThrow(GroupOpFormatError)
    expect(() => encodeGroupOp({ ...leave, prevHash: new Uint8Array(31) })).toThrow(
      GroupOpFormatError,
    )
    expect(() => encodeGroupOp({ ...leave, name: 'nom' })).toThrow(GroupOpFormatError)
    expect(() => encodeGroupOp({ ...leave, type: 5 })).toThrow(GroupOpFormatError)
    expect(() => encodeGroupOp({ ...leave, type: 5, name: 'x'.repeat(65) })).toThrow(
      GroupOpFormatError,
    )
    expect(() => encodeGroupOp({ ...leave, at: 1.5 })).toThrow(GroupOpFormatError)
  })
})

describe('GRP-12, ADR 0051 (décision 8) : une opération ne compte qu’avec le certificat vérifié de son acteur', () => {
  const store = {
    loadAuthority: () => Promise.resolve(base64url(record(document.authority), 'publicKey')),
  } as unknown as KeyStore
  const vector = record(records(document.chain)[1])
  const fields = record(vector.fields)
  const served: ServedGroupOp = {
    conversationId: string(fields, 'conversationId'),
    seq: decimal(fields, 'seq'),
    actorId: string(fields, 'actorId'),
    type: 2,
    prevHash: string(fields, 'prevHash'),
    actorCertSerial: string(fields, 'actorCertSerial'),
    targets: strings(fields, 'targets'),
    name: string(fields, 'name'),
    at: decimal(fields, 'at'),
    signature: string(vector, 'signature'),
  }
  const raw = record(
    groupMembers(document).find((member) => string(member, 'userId') === served.actorId)
      ?.certificate,
  )
  const certificate = {
    ...raw,
    notBefore: decimal(raw, 'notBefore'),
    notAfter: decimal(raw, 'notAfter'),
  } as unknown as ServedCertificate
  const actor = { certificate, revokedAt: null }

  it('GRP-12 : l’ADD de Bob, signé par son IK certifiée : la clé de Bob, à comparer au registre', async () => {
    expect(await verifyGroupOpFrom(store, served, actor)).toEqual({
      certSerial: fromBase64Url(certificate.serial),
      ikPublic: fromBase64Url(certificate.ikPublic),
      notBefore: certificate.notBefore,
    })
  })

  it.each<[string, () => Promise<unknown>]>([
    [
      'révoqué avant l’opération',
      () => verifyGroupOpFrom(store, served, { ...actor, revokedAt: served.at }),
    ],
    [
      'd’un autre acteur',
      () =>
        verifyGroupOpFrom(store, { ...served, actorId: string(fields, 'conversationId') }, actor),
    ],
    [
      'd’un autre numéro de série',
      () =>
        verifyGroupOpFrom(store, { ...served, actorCertSerial: 'AAAAAAAAAAAAAAAAAAAAAA' }, actor),
    ],
    [
      'pour d’autres cibles',
      () => verifyGroupOpFrom(store, { ...served, targets: [served.actorId] }, actor),
    ],
    ['de forme invalide', () => verifyGroupOpFrom(store, { ...served, type: 4 }, actor)],
    ['à signature illisible', () => verifyGroupOpFrom(store, { ...served, signature: '!' }, actor)],
  ])('GRP-13 : une opération %s n’est pas crue', async (_name, verify) => {
    expect(await verify()).toBeNull()
  })
})
