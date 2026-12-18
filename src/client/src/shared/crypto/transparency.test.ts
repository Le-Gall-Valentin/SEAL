import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromBase64Url } from './base64url'
import { record, records, string, strings, base64url, number } from './testing/vectorReader'
import {
  encodeTreeHead,
  leafHash,
  verifyConsistency,
  verifyInclusion,
  verifySignedTreeHead,
} from './transparency'

const read = (file: string) =>
  record(
    JSON.parse(
      readFileSync(new URL(`../../../../protocol/vectors/${file}`, import.meta.url), 'utf8'),
    ),
  )
const document = read('transparency.json')
const authority = base64url(record(read('identity.json').authority), 'publicKey')
const certificates = strings(document, 'certificates').map(fromBase64Url)
const rootOf = (size: number) =>
  fromBase64Url(
    string(
      records(document.roots).find((root) => number(root, 'treeSize') === size) ?? {},
      'rootHash',
    ),
  )
const hashes = (json: ReturnType<typeof record>, field: string) =>
  strings(json, field).map(fromBase64Url)

describe('KEY-15 : journal de transparence (PROTOCOL.md section 13, ADR 0059, RFC 9162)', () => {
  it('QA-02 : feuille SHA-256(0x00 ‖ cert_bytes) de chaque certificat', async () => {
    const leaves = await Promise.all(certificates.map(leafHash))
    expect(leaves).toEqual(hashes(document, 'leafHashes'))
  })

  it.each(
    records(document.inclusion).map(
      (proof) => [number(proof, 'leafIndex'), number(proof, 'treeSize'), proof] as const,
    ),
  )('QA-02 : la feuille %i est incluse dans l’arbre de %i feuilles', async (index, size, proof) => {
    const leaf = await leafHash(certificates[index] ?? new Uint8Array())
    expect(await verifyInclusion(leaf, index, size, hashes(proof, 'path'), rootOf(size))).toBe(true)
  })

  it.each(
    records(document.consistency).map(
      (proof) => [number(proof, 'first'), number(proof, 'second'), proof] as const,
    ),
  )('QA-02 : l’arbre de %i feuilles prolonge celui de %i', async (first, second, proof) => {
    expect(
      await verifyConsistency(first, second, rootOf(first), rootOf(second), hashes(proof, 'proof')),
    ).toBe(true)
  })

  it.each(
    records(document.inclusionForgeries).map(
      (forgery) => [string(forgery, 'name'), forgery] as const,
    ),
  )('KEY-15 : preuve d’inclusion refusée : %s', async (_name, forgery) => {
    const index = number(forgery, 'leafIndex')
    const leaf = await leafHash(certificates[Math.min(index, 7)] ?? new Uint8Array())
    expect(
      await verifyInclusion(
        leaf,
        index,
        number(forgery, 'treeSize'),
        hashes(forgery, 'path'),
        base64url(forgery, 'rootHash'),
      ),
    ).toBe(false)
  })

  it.each(
    records(document.consistencyForgeries).map(
      (forgery) => [string(forgery, 'name'), forgery] as const,
    ),
  )('KEY-15 : preuve de cohérence refusée : %s', async (_name, forgery) => {
    expect(
      await verifyConsistency(
        number(forgery, 'first'),
        number(forgery, 'second'),
        base64url(forgery, 'firstRoot'),
        base64url(forgery, 'secondRoot'),
        hashes(forgery, 'proof'),
      ),
    ).toBe(false)
  })

  it('QA-02 : la tête SEAL-sth-v1 s’encode comme les vecteurs et la signature de l’Autorité la couvre', async () => {
    const sth = record(document.sth)
    const fields = record(sth.fields)
    const served = {
      treeSize: Number(string(fields, 'treeSize')),
      rootHash: string(fields, 'rootHash'),
      timestamp: Number(string(fields, 'timestamp')),
      signature: string(sth, 'signature'),
    }

    expect(encodeTreeHead({ ...served, rootHash: fromBase64Url(served.rootHash) })).toEqual(
      base64url(sth, 'encoded'),
    )
    expect(await verifySignedTreeHead(served, authority)).toEqual({
      treeSize: 8,
      rootHash: rootOf(8),
    })
  })

  it.each(
    records(document.sthForgeries).map((forgery) => [string(forgery, 'name'), forgery] as const),
  )('KEY-15 : tête refusée : %s', async (_name, forgery) => {
    const fields = record(forgery.fields)
    const served = {
      treeSize: Number(string(fields, 'treeSize')),
      rootHash: string(fields, 'rootHash'),
      timestamp: Number(string(fields, 'timestamp')),
      signature: string(forgery, 'signature'),
    }
    expect(await verifySignedTreeHead(served, authority)).toBeUndefined()
  })

  it('KEY-15, A10 : une entrée mal formée est refusée sans exception', async () => {
    expect(
      await verifySignedTreeHead(
        { treeSize: -1, rootHash: '!!', timestamp: 0, signature: '' },
        authority,
      ),
    ).toBeUndefined()
    expect(await verifyInclusion(new Uint8Array(32), 0, 0, [], new Uint8Array(32))).toBe(false)
    expect(await verifyConsistency(2, 2, new Uint8Array(32), new Uint8Array(32), [])).toBe(false)
  })
})
