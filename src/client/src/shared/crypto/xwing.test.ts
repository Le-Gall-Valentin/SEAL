import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { describeXWingVectors } from './testing/xwingVectorSuite'
import { record } from './testing/vectorReader'
import { xwingKeyPair } from './xwing'

// QA-02, MSG-50 : vecteurs produits par src/protocol/tools/gen_vectors.py (PROTOCOL.md 4.4, 5.2 et 6 ; ADR 0060).
function vectors(name: string) {
  return record(
    JSON.parse(
      readFileSync(new URL(`../../../../protocol/vectors/${name}`, import.meta.url), 'utf8'),
    ),
  )
}

describeXWingVectors(
  vectors('xwing.json'),
  vectors('envelope.json'),
  vectors('identity.json'),
  'Node',
)

describe('MSG-50 : graine X-Wing', () => {
  it('MSG-50 : une graine d’une autre taille que 32 octets ne donne aucune paire', async () => {
    for (const size of [0, 31, 33]) {
      await expect(xwingKeyPair(new Uint8Array(size)), String(size)).rejects.toBeInstanceOf(
        RangeError,
      )
    }
  })
})
