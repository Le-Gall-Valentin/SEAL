import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { FingerprintError, identityFingerprint } from './fingerprint'
import { record, records, string } from './testing/vectorReader'

const VECTORS = new URL('../../../../protocol/vectors/', import.meta.url)
const document = record(JSON.parse(readFileSync(new URL('fingerprint.json', VECTORS), 'utf8')))

describe('KEY-52 : empreinte de la clé d’identité (PROTOCOL.md 4.6)', () => {
  it.each(records(document.valid).map((vector) => [string(vector, 'name'), vector] as const))(
    'QA-02 : %s donne l’empreinte des vecteurs',
    async (_name, vector) => {
      const fingerprint = await identityFingerprint(fromBase64Url(string(vector, 'ikPublic')))

      expect(fingerprint).toBe(string(vector, 'fingerprint'))
      expect(fingerprint).toMatch(/^[0-9A-F]{64}$/)
    },
  )

  it.each(records(document.invalid).map((vector) => [string(vector, 'name'), vector] as const))(
    'KEY-52, échec fermé : %s est refusée',
    async (_name, vector) => {
      await expect(
        identityFingerprint(fromBase64Url(string(vector, 'ikPublic'))),
      ).rejects.toBeInstanceOf(FingerprintError)
    },
  )

  it('KEY-52 : une IK de 33 octets est refusée', async () => {
    await expect(identityFingerprint(new Uint8Array(33))).rejects.toBeInstanceOf(FingerprintError)
  })
})
