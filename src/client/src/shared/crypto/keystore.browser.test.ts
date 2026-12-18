import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CertificateFields } from './identity'
import { createKeyring, generateKeyring, keyringSecrets } from './keyring'
import { deleteDB, openDB } from 'idb'
import {
  type ContactEntry,
  eraseKeyStore,
  type KeyStore,
  KeyStoreBlockedError,
  openKeyStore,
  ownCertificateSerial,
  loadTransparencyHead,
  swapTransparencyHead,
  pinAuthority,
  saveCertificate,
} from './keystore'
import { generateRecoveryKey } from './recovery'

const USER_ID = '0192f7a1-ffff-7000-8000-00000000a11c'
const OTHER_ID = '0192f7a1-ffff-7000-8000-000000000b0b'

const opened: { store: KeyStore; name: string }[] = []

/** Une base par test, effacée après : aucun test ne voit l'état d'un autre. */
async function freshStore(name = `seal-test-${crypto.randomUUID()}`): Promise<KeyStore> {
  const store = await openKeyStore(name)
  opened.push({ store, name })
  return store
}

afterEach(async () => {
  vi.restoreAllMocks()
  // Toutes les connexions se ferment d'abord : une base encore ouverte bloquerait son effacement.
  const stores = opened.splice(0)
  for (const { store } of stores) {
    store.close()
  }
  for (const name of new Set(stores.map((entry) => entry.name))) {
    await new Promise((resolve) => {
      indexedDB.deleteDatabase(name).onsuccess = resolve
    })
  }
})

describe('KEY-40 : trousseau dans IndexedDB', () => {
  it('KEY-40 : un trousseau relu de la base signe toujours, et ses clés ne s’exportent pas', async () => {
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const store = await freshStore()
    await store.saveKeyring(keyring)

    const reloaded = await store.loadKeyring(USER_ID)
    if (reloaded === undefined) throw new Error('trousseau attendu')
    const message = new TextEncoder().encode('SEAL')
    const secrets = keyringSecrets(reloaded)
    const signature = await crypto.subtle.sign('Ed25519', secrets.identityKey, message)
    const publicKey = await crypto.subtle.importKey(
      'raw',
      reloaded.identityPublicKey,
      'Ed25519',
      false,
      ['verify'],
    )

    await expect(crypto.subtle.verify('Ed25519', publicKey, signature, message)).resolves.toBe(true)
    expect(reloaded.subkeys).toEqual(keyring.subkeys)
    expect(secrets.subkeyKeys).toHaveLength(2)
    // MSG-50, ADR 0060 (décision 6) : la graine X-Wing n'est enregistrée que scellée, sous une clé non extractable ;
    // la sous-clé X25519 de transition (décision 10) est une CryptoKey non extractable.
    const [sealed, transition] = secrets.subkeyKeys
    expect(sealed).not.toBeInstanceOf(CryptoKey)
    if (!(transition instanceof CryptoKey)) throw new Error('clé X25519 attendue')
    for (const key of [secrets.identityKey, secrets.vdk, secrets.seedKey, transition]) {
      expect(key.extractable).toBe(false)
      await expect(crypto.subtle.exportKey('jwk', key)).rejects.toThrow()
    }
    // Ni enveloppée par une autre clé : wrapKey exige aussi une clé extractable.
    const wrapping = await crypto.subtle.generateKey({ name: 'AES-KW', length: 256 }, false, [
      'wrapKey',
    ])
    await expect(
      crypto.subtle.wrapKey('pkcs8', secrets.identityKey, wrapping, 'AES-KW'),
    ).rejects.toThrow()
  })

  it('ADR 0027, point 12 : un trousseau dont une clé est extractable n’est pas enregistré', async () => {
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const secrets = keyringSecrets(keyring)
    const extractable = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ])
    const leaky = createKeyring(keyring, { ...secrets, identityKey: extractable.privateKey })
    const store = await freshStore()

    await expect(store.saveKeyring(leaky)).rejects.toThrow(TypeError)
    await expect(store.loadKeyring(USER_ID)).resolves.toBeUndefined()
  })

  it('KEY-40 : le trousseau d’un compte ne se lit pas sous un autre identifiant', async () => {
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const store = await freshStore()
    await store.saveKeyring(keyring)

    await expect(store.loadKeyring(OTHER_ID)).resolves.toBeUndefined()
    await expect(store.loadCertificate(USER_ID)).resolves.toBeUndefined()
  })

  it('KEY-40 : le trousseau survit à la fermeture de la base, comme à un rechargement de la page', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const first = await freshStore(name)
    await first.saveKeyring(keyring)
    first.close()

    const second = await freshStore(name)

    expect((await second.loadKeyring(USER_ID))?.identityPublicKey).toEqual(
      keyring.identityPublicKey,
    )
  })

  it('MSG-50 : un trousseau enregistré avant X-Wing, sans clé de graines, se relit et en reçoit une non extractable', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const store = await freshStore(name)
    const identity = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])
    const ek = await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits'])
    if (!('privateKey' in identity) || !('privateKey' in ek)) throw new Error('paires attendues')
    const createdAt = Date.now()
    const raw = await openDB(name)
    await raw.put('keyrings', {
      userId: USER_ID,
      identityPublicKey: new Uint8Array(await crypto.subtle.exportKey('raw', identity.publicKey)),
      subkeys: [
        {
          ekId: new Uint8Array(16),
          kem: 'DHKEM-X25519-HKDF-SHA256',
          publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', ek.publicKey)),
          createdAt,
          expiresAt: createdAt + 45 * 86_400_000,
        },
      ],
      createdAt,
      identityKey: identity.privateKey,
      subkeyKeys: [ek.privateKey],
      vdk: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']),
    })
    raw.close()

    const reloaded = await store.loadKeyring(USER_ID)
    const seedKey = reloaded === undefined ? undefined : keyringSecrets(reloaded).seedKey

    expect(reloaded?.subkeys).toHaveLength(1)
    expect(seedKey?.extractable).toBe(false)
    expect(seedKey?.algorithm.name).toBe('AES-GCM')
  })

  it('MSG-50 : une graine X-Wing enregistrée sans sa clé de graines refuse le trousseau', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const store = await freshStore(name)
    await store.saveKeyring(
      (await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())).keyring,
    )
    const raw = await openDB(name)
    const stored: unknown = await raw.get('keyrings', USER_ID)
    if (typeof stored !== 'object' || stored === null) throw new Error('trousseau attendu')
    await raw.put('keyrings', { ...stored, seedKey: undefined })
    raw.close()

    await expect(store.loadKeyring(USER_ID)).rejects.toThrow(TypeError)
  })

  it('ADR 0012 (Q6) : l’enregistrement demande que la base ne soit pas évincée', async () => {
    const persist = vi.spyOn(navigator.storage, 'persist').mockResolvedValue(true)
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const store = await freshStore()

    await store.saveKeyring(keyring)

    expect(persist).toHaveBeenCalled()
  })

  it('ADR 0012 (Q6) : un refus de persistance n’empêche pas l’enregistrement', async () => {
    vi.spyOn(navigator.storage, 'persist').mockRejectedValue(
      new DOMException('refus', 'NotAllowedError'),
    )
    const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    const store = await freshStore()

    await store.saveKeyring(keyring)

    expect(await store.loadKeyring(USER_ID)).toBeDefined()
  })
})

describe('KEY-11 : clé de l’Autorité épinglée', () => {
  const first = new Uint8Array(32).fill(1)
  const second = new Uint8Array(32).fill(2)

  it('KEY-11 : la première clé est épinglée, et une autre ne la remplace jamais', async () => {
    const store = await freshStore()

    await expect(store.loadAuthority()).resolves.toBeUndefined()
    await expect(pinAuthority(store, first)).resolves.toEqual(first)
    await expect(pinAuthority(store, second)).resolves.toEqual(first)
    await expect(store.loadAuthority()).resolves.toEqual(first)
  })

  it('KEY-11 : deux onglets qui épinglent en même temps gardent une seule clé', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const left = await freshStore(name)
    const right = await freshStore(name)

    const [fromLeft, fromRight] = await Promise.all([
      pinAuthority(left, first),
      pinAuthority(right, second),
    ])

    expect(fromLeft).toEqual(fromRight)
    await expect(left.loadAuthority()).resolves.toEqual(fromLeft)
  })

  it('KEY-11 : la clé rendue est une copie : la modifier ne change pas l’épinglage', async () => {
    const store = await freshStore()
    const pinned = await pinAuthority(store, first)
    pinned.fill(9)

    await expect(store.loadAuthority()).resolves.toEqual(first)
  })
})

describe('KEY-06 : certificat enregistré', () => {
  const certificate: CertificateFields & { readonly signature: Uint8Array } = {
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

  it('KEY-06 : un certificat enregistré se relit à l’identique, pour son seul compte', async () => {
    const store = await freshStore()

    await saveCertificate(store, USER_ID, certificate)

    await expect(store.loadCertificate(USER_ID)).resolves.toEqual(certificate)
    await expect(store.loadCertificate(OTHER_ID)).resolves.toBeUndefined()
  })

  it('7.5, MSG-24 : le numéro de série du certificat enregistré se rend en base64url, ou rien sans certificat', async () => {
    const store = await freshStore()
    await saveCertificate(store, USER_ID, certificate)

    await expect(ownCertificateSerial(store, USER_ID)).resolves.toBe('AwMDAwMDAwMDAwMDAwMDAw')
    await expect(ownCertificateSerial(store, OTHER_ID)).resolves.toBeUndefined()
  })

  it('KEY-06 : seul un trousseau ouvert par openKeyStore accepte un certificat', async () => {
    const forged: KeyStore = {
      loadKeyring: () => Promise.resolve(undefined),
      saveKeyring: () => Promise.resolve(),
      loadCertificate: () => Promise.resolve(undefined),
      loadAuthority: () => Promise.resolve(undefined),
      loadContact: () => Promise.resolve(undefined),
      updateContact: () => Promise.reject(new Error('registre absent')),
      loadGroupHead: () => Promise.resolve(undefined),
      advanceGroupHead: () => Promise.resolve(),
      close: () => undefined,
    }

    await expect(saveCertificate(forged, USER_ID, certificate)).rejects.toThrow(TypeError)
  })
})

describe('KEY-50, ADR 0043 point 11, ADR 0047 décision 9 : registre des contacts, par compte local', () => {
  const THIRD_ID = '0192f7a1-ffff-7000-8000-00000000c0c0'
  const entry: ContactEntry = {
    ownerId: USER_ID,
    userId: OTHER_ID,
    certSerial: new Uint8Array(16).fill(3),
    ikPublic: new Uint8Array(32).fill(4),
    notBefore: 1_764_300_000_000,
    firstSeenAt: 1_764_400_000_000,
    verifiedAt: null,
    formerIkPublics: [new Uint8Array(32).fill(8)],
    pending: {
      certSerial: new Uint8Array(16).fill(5),
      ikPublic: new Uint8Array(32).fill(6),
      notBefore: 1_764_300_100_000,
      seenAt: 1_764_400_100_000,
    },
  }

  it('KEY-50 : une entrée se relit telle qu’écrite, et un inconnu rend undefined', async () => {
    const store = await freshStore()

    await expect(store.updateContact(USER_ID, OTHER_ID, () => entry)).resolves.toEqual(entry)

    await expect(store.loadContact(USER_ID, OTHER_ID)).resolves.toEqual(entry)
    await expect(store.loadContact(USER_ID, THIRD_ID)).resolves.toBeUndefined()
  })

  it('ADR 0047 décision 9 : un autre compte du même navigateur ne voit pas le registre du premier', async () => {
    const store = await freshStore()
    await store.updateContact(USER_ID, OTHER_ID, () => entry)

    await expect(store.loadContact(THIRD_ID, OTHER_ID)).resolves.toBeUndefined()
  })

  it('KEY-50 : deux mises à jour concurrentes partent chacune de l’entrée écrite par l’autre', async () => {
    const store = await freshStore()
    const bump = (current: ContactEntry | undefined) => ({
      ...(current ?? entry),
      firstSeenAt: (current?.firstSeenAt ?? 0) + 1,
    })

    await Promise.all([
      store.updateContact(USER_ID, OTHER_ID, bump),
      store.updateContact(USER_ID, OTHER_ID, bump),
    ])

    await expect(store.loadContact(USER_ID, OTHER_ID)).resolves.toMatchObject({ firstSeenAt: 2 })
  })

  it('KEY-50 : une entrée rendue pour un autre contact ou un autre compte est refusée', async () => {
    const store = await freshStore()

    await expect(store.updateContact(USER_ID, THIRD_ID, () => entry)).rejects.toThrow(TypeError)
    await expect(store.updateContact(THIRD_ID, OTHER_ID, () => entry)).rejects.toThrow(TypeError)
  })

  it.each([
    ['une ikPublic de 31 octets', { ...entry, ikPublic: new Uint8Array(31) }],
    ['un numéro de série de 15 octets', { ...entry, certSerial: new Uint8Array(15) }],
    [
      'une clé en attente de 33 octets',
      {
        ...entry,
        pending: {
          seenAt: 1_764_400_100_000,
          certSerial: new Uint8Array(16).fill(5),
          ikPublic: new Uint8Array(33),
          notBefore: 1_764_300_100_000,
        },
      },
    ],
    ['une date de certificat négative', { ...entry, notBefore: -1 }],
    ['une date de certificat non entière', { ...entry, notBefore: 1.5 }],
    ['un identifiant en majuscules', { ...entry, userId: OTHER_ID.toUpperCase() }],
    ['un compte en majuscules', { ...entry, ownerId: USER_ID.toUpperCase() }],
    ['une ancienne clé de 31 octets', { ...entry, formerIkPublics: [new Uint8Array(31)] }],
  ])('KEY-50 : %s n’est pas enregistrée', async (_cas, bad) => {
    const store = await freshStore()

    await expect(store.updateContact(bad.ownerId, bad.userId, () => bad)).rejects.toThrow(TypeError)
    await expect(store.loadContact(bad.ownerId, bad.userId)).resolves.toBeUndefined()
  })

  it('ADR 0054 (décision 9) : une entrée enregistrée sans notBefore se relit avec 0, la sienne et celle de l’attente', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const store = await freshStore(name)
    // Une entrée d'avant la PR 3 du lot 5 : ni la clé acceptée ni l'attente n'ont de notBefore.
    const legacyPending = {
      certSerial: new Uint8Array(16).fill(5),
      ikPublic: new Uint8Array(32).fill(6),
      seenAt: 1_764_400_100_000,
    }
    const legacyEntry = {
      ownerId: USER_ID,
      userId: OTHER_ID,
      certSerial: entry.certSerial,
      ikPublic: entry.ikPublic,
      firstSeenAt: entry.firstSeenAt,
      verifiedAt: null,
      formerIkPublics: entry.formerIkPublics,
    }
    const raw = await openDB(name)
    await raw.put('contacts', { ...legacyEntry, pending: legacyPending })
    raw.close()

    await expect(store.loadContact(USER_ID, OTHER_ID)).resolves.toEqual({
      ...entry,
      notBefore: 0,
      pending: { ...legacyPending, notBefore: 0 },
    })
  })

  it('ADR 0043 point 11 : une base de version 1 passe en version 3 sans perdre son autorité épinglée', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const legacy = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('authority')
        db.createObjectStore('keyrings', { keyPath: 'userId' })
        db.createObjectStore('certificates', { keyPath: 'userId' })
      },
    })
    await legacy.put('authority', { publicKey: new Uint8Array(32).fill(9) }, 'ca')
    legacy.close()

    const store = await freshStore(name)
    await store.updateContact(USER_ID, OTHER_ID, () => entry)

    await expect(store.loadAuthority()).resolves.toEqual(new Uint8Array(32).fill(9))
    await expect(store.loadContact(USER_ID, OTHER_ID)).resolves.toEqual(entry)
  })

  it('ADR 0047 décision 9 : le magasin contacts d’une base de version 2 (né sur la branche) est recréé par compte', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const legacy = await openDB(name, 2, {
      upgrade(db) {
        db.createObjectStore('authority')
        db.createObjectStore('keyrings', { keyPath: 'userId' })
        db.createObjectStore('certificates', { keyPath: 'userId' })
        db.createObjectStore('contacts', { keyPath: 'userId' })
      },
    })
    await legacy.put('contacts', { userId: OTHER_ID })
    legacy.close()

    const store = await freshStore(name)

    await expect(store.loadContact(USER_ID, OTHER_ID)).resolves.toBeUndefined()
    await expect(store.updateContact(USER_ID, OTHER_ID, () => entry)).resolves.toEqual(entry)
  })
})

describe('GRP-13, ADR 0053 décision 1 : dernière tête vérifiée du journal de chaque groupe, par compte local', () => {
  const GROUP = '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9'
  const head = (seq: number) => ({
    ownerId: USER_ID,
    conversationId: GROUP,
    seq,
    opHash: String(seq).repeat(43).slice(0, 43),
  })

  it('ADR 0053 : une tête retenue se relit, ne recule jamais, et reste propre à son compte', async () => {
    const store = await freshStore()

    await expect(store.loadGroupHead(USER_ID, GROUP)).resolves.toBeUndefined()
    await store.advanceGroupHead(head(3))
    await store.advanceGroupHead(head(2))
    await expect(store.loadGroupHead(USER_ID, GROUP)).resolves.toEqual(head(3))
    await store.advanceGroupHead(head(5))
    await expect(store.loadGroupHead(USER_ID, GROUP)).resolves.toEqual(head(5))
    await expect(store.loadGroupHead(OTHER_ID, GROUP)).resolves.toBeUndefined()
  })

  it('ADR 0053 : la tête survit à la fermeture de la base, comme à un rechargement de la page', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const first = await freshStore(name)
    await first.advanceGroupHead(head(4))
    first.close()

    const reopened = await freshStore(name)
    await expect(reopened.loadGroupHead(USER_ID, GROUP)).resolves.toEqual(head(4))
  })
})

describe('KEY-15, ADR 0059 : dernière tête vérifiée du journal de transparence, par compte local', () => {
  const head = (treeSize: number, fill: number) => ({
    ownerId: USER_ID,
    treeSize,
    rootHash: new Uint8Array(32).fill(fill),
  })

  it('KEY-15, ADR 0059 (décision 11) : la tête avance seulement depuis celle lue au départ, et reste propre à son compte', async () => {
    const store = await freshStore()

    await expect(loadTransparencyHead(store, USER_ID)).resolves.toBeUndefined()
    await expect(swapTransparencyHead(store, undefined, head(5, 1))).resolves.toBe('advanced')
    await expect(swapTransparencyHead(store, head(5, 1), head(8, 4))).resolves.toBe('advanced')
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toEqual(head(8, 4))
    await expect(loadTransparencyHead(store, OTHER_ID)).resolves.toBeUndefined()
  })

  it('KEY-15 : un autre onglet a retenu la même taille avec une autre racine : divergence, rien n’est écrit', async () => {
    const store = await freshStore()
    await swapTransparencyHead(store, undefined, head(5, 1))
    await swapTransparencyHead(store, head(5, 1), head(8, 4))

    await expect(swapTransparencyHead(store, head(5, 1), head(8, 7))).resolves.toBe('diverged')
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toEqual(head(8, 4))
  })

  it('KEY-15 : un autre onglet a déjà retenu la même tête : rien à écrire', async () => {
    const store = await freshStore()
    await swapTransparencyHead(store, undefined, head(8, 4))

    await expect(swapTransparencyHead(store, undefined, head(8, 4))).resolves.toBe('advanced')
  })

  it('KEY-15 : un autre onglet a retenu une autre taille : la tête a bougé, rien n’est écrit', async () => {
    const store = await freshStore()
    await swapTransparencyHead(store, undefined, head(9, 4))

    await expect(swapTransparencyHead(store, head(5, 1), head(8, 2))).resolves.toBe('moved')
    await expect(swapTransparencyHead(store, undefined, head(3, 2))).resolves.toBe('moved')
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toEqual(head(9, 4))
  })

  it('KEY-15 : une base de version 4 passe en version 5 sans perdre ses têtes de groupe', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const legacy = await openDB(name, 4, {
      upgrade(db) {
        db.createObjectStore('authority')
        db.createObjectStore('keyrings', { keyPath: 'userId' })
        db.createObjectStore('certificates', { keyPath: 'userId' })
        db.createObjectStore('contacts', { keyPath: ['ownerId', 'userId'] })
        db.createObjectStore('groupHeads', { keyPath: ['ownerId', 'conversationId'] })
      },
    })
    const group = { ownerId: USER_ID, conversationId: OTHER_ID, seq: 2, opHash: 'a'.repeat(43) }
    await legacy.put('groupHeads', group)
    legacy.close()

    const store = await freshStore(name)
    await swapTransparencyHead(store, undefined, head(2, 9))

    await expect(store.loadGroupHead(USER_ID, OTHER_ID)).resolves.toEqual(group)
    await expect(loadTransparencyHead(store, USER_ID)).resolves.toEqual(head(2, 9))
  })
})

describe('A10, ADR 0053 : montée de version de la base', () => {
  it('A10 : un trousseau ouvert cède sa connexion à une version plus récente, au lieu de la bloquer', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    await freshStore(name)

    const newer = await Promise.race([
      openDB(name, 99).then((database) => {
        database.close()
        return 'ouverte'
      }),
      new Promise((resolve) => {
        setTimeout(() => {
          resolve('bloquée')
        }, 2_000)
      }),
    ])

    expect(newer).toBe('ouverte')
  })

  it('ADR 0053 décision 11 : bloquée par un onglet resté sur une version précédente, l’ouverture échoue au lieu d’attendre', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    // Un onglet ancien : une connexion à la version 3 qui ne cède pas à la montée de version.
    const old = await openDB(name, 3)

    await expect(openKeyStore(name)).rejects.toBeInstanceOf(KeyStoreBlockedError)
    old.close()
    await deleteDB(name)
  })
})

describe('KEY-42, ADR 0054 (décision 1) : effacer les clés de cet appareil', () => {
  async function exists(name: string): Promise<boolean> {
    return (await indexedDB.databases()).some((database) => database.name === name)
  }

  it('KEY-42 : toute la base est supprimée : trousseau, Autorité épinglée, registre, têtes des journaux', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const store = await freshStore(name)
    const generated = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
    await store.saveKeyring(generated.keyring)
    await pinAuthority(store, new Uint8Array(32).fill(7))
    await store.updateContact(USER_ID, OTHER_ID, () => ({
      ownerId: USER_ID,
      userId: OTHER_ID,
      certSerial: new Uint8Array(16).fill(3),
      ikPublic: new Uint8Array(32).fill(4),
      notBefore: 1_764_300_000_000,
      firstSeenAt: 1_764_400_000_000,
      verifiedAt: null,
      formerIkPublics: [],
      pending: null,
    }))

    await eraseKeyStore(store)

    expect(await exists(name)).toBe(false)
    const reopened = await freshStore(name)
    await expect(reopened.loadKeyring(USER_ID)).resolves.toBeUndefined()
    await expect(reopened.loadAuthority()).resolves.toBeUndefined()
    await expect(reopened.loadContact(USER_ID, OTHER_ID)).resolves.toBeUndefined()
  })

  it('KEY-42 : la connexion de cet onglet est fermée ; un second effacement est sans effet', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const store = await freshStore(name)

    await eraseKeyStore(store)
    await eraseKeyStore(store)

    expect(await exists(name)).toBe(false)
    await expect(store.loadKeyring(USER_ID)).rejects.toThrow()
  })

  it('ADR 0054 (décision 19) : retenue par un onglet qui ne cède pas, la suppression le signale, attend, puis se fait à sa fermeture', async () => {
    const name = `seal-test-${crypto.randomUUID()}`
    const store = await freshStore(name)
    // Un onglet ancien : une connexion qui ne se ferme pas à la demande.
    const old = await openDB(name)
    const blocked = vi.fn()
    let done = false

    const erasing = eraseKeyStore(store, blocked).then(() => {
      done = true
    })
    await expect.poll(() => blocked.mock.calls.length).toBe(1)
    expect(done).toBe(false)
    old.close()
    await erasing

    expect(await exists(name)).toBe(false)
  })
})
