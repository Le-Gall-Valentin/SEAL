import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openCek, sealCek } from './hpke'
import { XWING_KEM } from './identity'
import { describeXWingVectors } from './testing/xwingVectorSuite'
import { record } from './testing/vectorReader'
import { newSeed, newSeedKey, sealSeed, withXWingPair, XWING, xwingPublicKey } from './xwing'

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
      await expect(
        withXWingPair(new Uint8Array(size), () => Promise.resolve(undefined)),
        String(size),
      ).rejects.toBeInstanceOf(RangeError)
    }
  })
})

describe('MSG-50, ADR 0060 décision 14 : copies de la graine effacées après usage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** Intercepte la bibliothèque : la copie de la graine qu'elle reçoit et la clé privée qu'elle rend. */
  function captureLibrary(): { readonly given: Uint8Array[]; readonly privateKeys: Uint8Array[] } {
    const given: Uint8Array[] = []
    const privateKeys: Uint8Array[] = []
    const original = XWING.generateKeyPairDerand.bind(XWING)
    vi.spyOn(XWING, 'generateKeyPairDerand').mockImplementation(async (sk) => {
      const pair = await original(sk)
      given.push(sk)
      const key: unknown = Reflect.get(pair.privateKey, 'key')
      if (key instanceof Uint8Array) {
        privateKeys.push(key)
      }
      return pair
    })
    return { given, privateKeys }
  }

  const zeroed = (bytes: Uint8Array) => bytes.every((byte) => byte === 0)

  it('MSG-50 : la clé publique dérivée, la copie remise à la bibliothèque et sa clé privée sont effacées', async () => {
    const captured = captureLibrary()
    const seed = newSeed()

    await xwingPublicKey(seed)

    expect(captured.given).toHaveLength(1)
    expect(captured.privateKeys).toHaveLength(1)
    expect([...captured.given, ...captured.privateKeys].every(zeroed)).toBe(true)
    expect(zeroed(seed)).toBe(false)
  })

  it('MSG-50 : à l’ouverture d’une CEK, la copie de la graine et la clé privée de la bibliothèque sont effacées', async () => {
    const seed = newSeed()
    const info = new Uint8Array([1])
    const aad = new Uint8Array([2])
    const cek = crypto.getRandomValues(new Uint8Array(32))
    const sealed = await sealCek(XWING_KEM, await xwingPublicKey(seed), info, aad, cek)
    const captured = captureLibrary()

    const opened = await openCek({ kem: XWING_KEM, seed }, sealed.enc, sealed.wrappedCek, info, aad)

    expect(opened).toEqual(cek)
    expect(captured.privateKeys).toHaveLength(1)
    expect([...captured.given, ...captured.privateKeys].every(zeroed)).toBe(true)
  })

  it('MSG-50 : la copie de la graine chiffrée par sealSeed est effacée', async () => {
    const plaintexts: Uint8Array[] = []
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle)
    vi.spyOn(crypto.subtle, 'encrypt').mockImplementation(async (algorithm, key, data) => {
      const result = await encrypt(algorithm, key, data)
      if (data instanceof Uint8Array) {
        plaintexts.push(data)
      }
      return result
    })
    const seed = newSeed()

    await sealSeed(await newSeedKey(), seed)

    expect(plaintexts).toHaveLength(1)
    expect(plaintexts.every(zeroed)).toBe(true)
    expect(zeroed(seed)).toBe(false)
  })
})
