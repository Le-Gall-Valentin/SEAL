import { afterEach, describe, expect, it } from 'vitest'
import { deleteDB } from 'idb'
import { toBase64Url } from './base64url'
import { encodeCertificate } from './identity'
import {
  type KeyStore,
  loadTransparencyHead,
  openKeyStore,
  pinAuthority,
  saveCertificate,
  swapTransparencyHead,
} from './keystore'
import {
  certificateLogged,
  checkTransparency,
  encodeTreeHead,
  leafHash,
  type ServedInclusion,
  type TransparencySource,
} from './transparency'

const USER_ID = '0192f7a1-ffff-7000-8000-00000000a11c'
const certificate = {
  serial: new Uint8Array(16).fill(3),
  issuerKeyId: new Uint8Array(8).fill(4),
  subjectId: USER_ID,
  username: 'valentin.dupont',
  ikPublic: new Uint8Array(32).fill(5),
  notBefore: 1,
  notAfter: 2,
  usage: 3,
  signature: new Uint8Array(64).fill(6),
}
const SERIAL = toBase64Url(certificate.serial)
const opened: { store: KeyStore; name: string }[] = []

afterEach(async () => {
  const stores = opened.splice(0)
  for (const { store } of stores) {
    store.close()
  }
  await Promise.all(stores.map(({ name }) => deleteDB(name)))
})

async function digest(...parts: Uint8Array[]): Promise<Uint8Array<ArrayBuffer>> {
  const data = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    data.set(part, offset)
    offset += part.length
  }
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data))
}
const node = (left: Uint8Array, right: Uint8Array) => digest(new Uint8Array([1]), left, right)

/** Journal de trois feuilles, la sienne au milieu : racines des tailles 2 et 3, chemins et preuve 2 → 3 (RFC 9162). */
async function tree() {
  const other = await leafHash(new Uint8Array([7]))
  const own = await leafHash(encodeCertificate(certificate))
  const last = await leafHash(new Uint8Array([8]))
  const root2 = await node(other, own)
  const evil = await leafHash(new Uint8Array([66]))
  return {
    other,
    own,
    last,
    evil,
    root2,
    root3evil: await node(root2, evil),
    root3: await node(root2, last),
    path2: [other],
    path3: [other, last],
    consistency23: [last],
  }
}

async function authority() {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))
  const sign = async (treeSize: number, rootHash: Uint8Array) => ({
    treeSize,
    rootHash: toBase64Url(rootHash),
    timestamp: 1_766_000_000_000,
    signature: toBase64Url(
      new Uint8Array(
        await crypto.subtle.sign(
          'Ed25519',
          keys.privateKey,
          encodeTreeHead({ treeSize, rootHash, timestamp: 1_766_000_000_000 }),
        ),
      ),
    ),
  })
  return { publicKey, sign }
}

async function setUp(): Promise<{
  store: KeyStore
  ca: Awaited<ReturnType<typeof authority>>
  log: Awaited<ReturnType<typeof tree>>
}> {
  const name = `seal-test-${crypto.randomUUID()}`
  const store = await openKeyStore(name)
  opened.push({ store, name })
  const ca = await authority()
  await pinAuthority(store, ca.publicKey)
  await saveCertificate(store, USER_ID, certificate)
  return { store, ca, log: await tree() }
}

const proof = (leafIndex: number, treeSize: number, path: Uint8Array[]): ServedInclusion => ({
  leafIndex,
  treeSize,
  path: path.map(toBase64Url),
})

function source(
  parts: Partial<TransparencySource> & Pick<TransparencySource, 'head'>,
): TransparencySource {
  return {
    inclusion: () => Promise.reject(new Error('inattendu')),
    consistency: () => Promise.reject(new Error('inattendu')),
    ...parts,
  }
}

describe('KEY-15, ADR 0059 : le client vérifie son certificat dans le journal de transparence', () => {
  it('KEY-15 : tête signée par l’Autorité épinglée et certificat inclus : logged, et la tête est retenue', async () => {
    const { store, ca, log } = await setUp()
    const asked: [string, number][] = []

    const result = await checkTransparency(
      store,
      USER_ID,
      source({
        head: () => ca.sign(3, log.root3),
        inclusion: (serial, treeSize) => {
          asked.push([serial, treeSize])
          return Promise.resolve(proof(1, 3, log.path3))
        },
      }),
    )

    expect(result).toBe('logged')
    expect(asked).toEqual([[SERIAL, 3]])
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toEqual({
      ownerId: USER_ID,
      treeSize: 3,
      rootHash: log.root3,
    })
  })

  it('KEY-15 : une tête plus grande qui prolonge la tête retenue, preuve de cohérence vérifiée : logged', async () => {
    const { store, ca, log } = await setUp()
    await swapTransparencyHead(store, undefined, {
      ownerId: USER_ID,
      treeSize: 2,
      rootHash: log.root2,
    })

    const result = await checkTransparency(
      store,
      USER_ID,
      source({
        head: () => ca.sign(3, log.root3),
        consistency: (from, to) => {
          expect([from, to]).toEqual([2, 3])
          return Promise.resolve(log.consistency23.map(toBase64Url))
        },
        inclusion: () => Promise.resolve(proof(1, 3, log.path3)),
      }),
    )

    expect(result).toBe('logged')
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toMatchObject({ treeSize: 3 })
  })

  it('KEY-15 : même tête que la retenue : logged, sans preuve de cohérence', async () => {
    const { store, ca, log } = await setUp()
    await swapTransparencyHead(store, undefined, {
      ownerId: USER_ID,
      treeSize: 3,
      rootHash: log.root3,
    })

    await expect(
      checkTransparency(
        store,
        USER_ID,
        source({
          head: () => ca.sign(3, log.root3),
          inclusion: () => Promise.resolve(proof(1, 3, log.path3)),
        }),
      ),
    ).resolves.toBe('logged')
  })

  it.each([
    ['une tête plus courte que la retenue', 3, 'root3', 2, 'root2'],
    ['une tête de même taille avec une autre racine', 2, 'other', 2, 'root2'],
  ] as const)(
    'KEY-15 : %s : unlogged, et la tête retenue ne change pas',
    async (_name, keptSize, keptRoot, size, root) => {
      const { store, ca, log } = await setUp()
      const kept = { ownerId: USER_ID, treeSize: keptSize, rootHash: log[keptRoot] }
      await swapTransparencyHead(store, undefined, kept)

      await expect(
        checkTransparency(
          store,
          USER_ID,
          source({
            head: () => ca.sign(size, log[root]),
            inclusion: () => Promise.resolve(proof(1, size, log.path2)),
          }),
        ),
      ).resolves.toBe('unlogged')
      await expect(loadTransparencyHead(store, USER_ID)).resolves.toEqual(kept)
    },
  )

  it('KEY-15 : une preuve de cohérence fausse (journal réécrit) : unlogged', async () => {
    const { store, ca, log } = await setUp()
    await swapTransparencyHead(store, undefined, {
      ownerId: USER_ID,
      treeSize: 2,
      rootHash: log.root2,
    })

    await expect(
      checkTransparency(
        store,
        USER_ID,
        source({
          head: () => ca.sign(3, log.root3),
          consistency: () => Promise.resolve([toBase64Url(log.other)]),
          inclusion: () => Promise.resolve(proof(1, 3, log.path3)),
        }),
      ),
    ).resolves.toBe('unlogged')
  })

  it('KEY-15 : une tête signée par une autre clé que l’Autorité épinglée : unlogged', async () => {
    const { store, log } = await setUp()
    const impostor = await authority()

    await expect(
      checkTransparency(store, USER_ID, source({ head: () => impostor.sign(3, log.root3) })),
    ).resolves.toBe('unlogged')
  })

  it('KEY-15 : le certificat absent du journal (404) : unlogged', async () => {
    const { store, ca, log } = await setUp()

    await expect(
      checkTransparency(
        store,
        USER_ID,
        source({ head: () => ca.sign(3, log.root3), inclusion: () => Promise.resolve(undefined) }),
      ),
    ).resolves.toBe('unlogged')
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toBeUndefined()
  })

  it.each([
    ['un chemin faux', proof(1, 3, [new Uint8Array(32), new Uint8Array(32)])],
    ['une autre feuille', proof(0, 3, [])],
    ['une autre taille d’arbre', proof(1, 2, [])],
    ['un chemin mal encodé', { leafIndex: 1, treeSize: 3, path: ['**'] }],
  ])('KEY-15 : une preuve d’inclusion avec %s : unlogged', async (_name, served) => {
    const { store, ca, log } = await setUp()

    await expect(
      checkTransparency(
        store,
        USER_ID,
        source({ head: () => ca.sign(3, log.root3), inclusion: () => Promise.resolve(served) }),
      ),
    ).resolves.toBe('unlogged')
  })

  it('KEY-15, A10 : une panne du réseau est une erreur, jamais un verdict', async () => {
    const { store, ca, log } = await setUp()
    const down = () => Promise.reject(new TypeError('Failed to fetch'))

    await expect(checkTransparency(store, USER_ID, source({ head: down }))).rejects.toThrow(
      'Failed to fetch',
    )
    await expect(
      checkTransparency(
        store,
        USER_ID,
        source({ head: () => ca.sign(3, log.root3), inclusion: down }),
      ),
    ).rejects.toThrow('Failed to fetch')
  })
  it('KEY-15, ADR 0059 (décision 11) : deux onglets qui lisent deux histoires de même taille : l’un des deux bloque', async () => {
    const { store, ca, log } = await setUp()
    await swapTransparencyHead(store, undefined, {
      ownerId: USER_ID,
      treeSize: 2,
      rootHash: log.root2,
    })
    const view = (root: Uint8Array, last: Uint8Array) =>
      source({
        head: () => ca.sign(3, root),
        consistency: () => Promise.resolve([toBase64Url(last)]),
        inclusion: () => Promise.resolve(proof(1, 3, [log.other, last])),
      })

    const verdicts = await Promise.all([
      checkTransparency(store, USER_ID, view(log.root3, log.last)),
      checkTransparency(store, USER_ID, view(log.root3evil, log.evil)),
    ])

    expect(verdicts.toSorted()).toEqual(['logged', 'unlogged'])
  })

  it('KEY-15 : un autre onglet a avancé la tête pendant le contrôle : le contrôle recommence depuis elle', async () => {
    const { store, ca, log } = await setUp()
    await swapTransparencyHead(store, undefined, {
      ownerId: USER_ID,
      treeSize: 2,
      rootHash: log.root2,
    })
    let heads = 0

    const verdict = await checkTransparency(
      store,
      USER_ID,
      source({
        head: async () => {
          heads += 1
          if (heads === 1) {
            // Pendant cette lecture, un autre onglet retient la tête de taille 3.
            await swapTransparencyHead(
              store,
              { ownerId: USER_ID, treeSize: 2, rootHash: log.root2 },
              { ownerId: USER_ID, treeSize: 3, rootHash: log.root3 },
            )
            return ca.sign(2, log.root2)
          }
          return ca.sign(3, log.root3)
        },
        consistency: () => Promise.reject(new Error('inattendu')),
        inclusion: (_serial, treeSize) =>
          Promise.resolve(treeSize === 2 ? proof(1, 2, log.path2) : proof(1, 3, log.path3)),
      }),
    )

    expect(verdict).toBe('logged')
    expect(heads).toBe(2)
  })
})

describe('KEY-34, ADR 0061 (décision 16) : le certificat servi est inscrit au journal', () => {
  const keep = (store: KeyStore, treeSize: number, rootHash: Uint8Array) =>
    swapTransparencyHead(store, undefined, {
      ownerId: USER_ID,
      treeSize,
      rootHash: Uint8Array.from(rootHash),
    })

  it('inclus sous une tête signée qui prolonge celle retenue : vrai, sans retenir la nouvelle tête', async () => {
    const { store, ca, log } = await setUp()
    await keep(store, 2, log.root2)

    const logged = await certificateLogged(
      store,
      USER_ID,
      certificate,
      source({
        head: () => ca.sign(3, log.root3),
        inclusion: (serial, treeSize) =>
          Promise.resolve(serial === SERIAL && treeSize === 3 ? proof(1, 3, log.path3) : undefined),
        consistency: () => Promise.resolve(log.consistency23.map(toBase64Url)),
      }),
    )

    expect(logged).toBe(true)
    expect((await loadTransparencyHead(store, USER_ID))?.treeSize).toBe(2)
  })

  it('16.1 : absent du journal, faux', async () => {
    const { store, ca, log } = await setUp()
    const logged = await certificateLogged(
      store,
      USER_ID,
      certificate,
      source({ head: () => ca.sign(3, log.root3), inclusion: () => Promise.resolve(undefined) }),
    )
    expect(logged).toBe(false)
  })

  it('16.1 : une tête que l’Autorité épinglée n’a pas signée, faux', async () => {
    const { store, log } = await setUp()
    const other = await authority()
    const logged = await certificateLogged(
      store,
      USER_ID,
      certificate,
      source({
        head: () => other.sign(3, log.root3),
        inclusion: () => Promise.resolve(proof(1, 3, log.path3)),
      }),
    )
    expect(logged).toBe(false)
  })

  it('16.1 : une histoire qui ne prolonge pas la tête retenue (journal réécrit), faux', async () => {
    const { store, ca, log } = await setUp()
    await keep(store, 2, log.root2)
    const logged = await certificateLogged(
      store,
      USER_ID,
      certificate,
      source({
        head: () => ca.sign(3, log.root3evil),
        inclusion: () => Promise.resolve(proof(1, 3, [log.other, log.evil])),
        consistency: () => Promise.resolve([toBase64Url(log.last)]),
      }),
    )
    expect(logged).toBe(false)
  })
})
