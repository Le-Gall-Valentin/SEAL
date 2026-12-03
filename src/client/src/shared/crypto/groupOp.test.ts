import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { verifyEd25519 } from './ed25519'
import { encodeGroupOp, GroupOpFormatError, groupOpHash } from './groupOp'
import { actorKeyOf, groupForgeries, groupOpFields } from './testing/groupOpVectors'
import { base64url, record, records, string } from './testing/vectorReader'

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
