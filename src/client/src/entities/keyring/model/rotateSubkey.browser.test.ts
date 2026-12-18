import { describe, expect, it } from 'vitest'
import { type KeyStore } from '@/shared/crypto'
import { ApiError, withLock } from '@/shared/lib'
import { completeKeys, ForeignIdentityError, type KeysContext } from './completeKeys'
import { KEYS_LOCK } from './keyStatus'
import { rotateIfDue } from './rotateSubkey'
import { type FakeKeysServer, fakeKeysServer } from './testing/fakeKeysServer'
import {
  pinnedStore,
  VECTOR_CERTIFICATE,
  VECTOR_NEXT_VAULT,
  VECTOR_OWNER,
  VECTOR_SUBKEY_CREATED_AT,
  VECTOR_VAULT,
  vectorKeyring,
} from './testing/keyVectors'

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
/** KEY-21 : 30 jours après la création de la sous-clé publiée la plus récente. */
const DUE = VECTOR_SUBKEY_CREATED_AT + 30 * DAY_MS

interface Scenario {
  readonly server: FakeKeysServer
  readonly store: KeyStore
  readonly context: KeysContext
  /** Avance l'horloge commune du serveur et de l'appareil. */
  readonly at: (time: number) => void
}

/** Trousseau des vecteurs publié une minute après la création de sa sous-clé, comme à la première connexion. */
async function scenario(): Promise<Scenario> {
  let now = VECTOR_SUBKEY_CREATED_AT + MINUTE_MS
  const clock = () => now
  const server = fakeKeysServer(VECTOR_CERTIFICATE, clock)
  server.vault = VECTOR_VAULT
  const store = await pinnedStore()
  await store.saveKeyring(await vectorKeyring())
  const context = { api: server, store, owner: VECTOR_OWNER, clock: { now: clock } }
  await completeKeys(context)
  server.calls.length = 0
  return {
    server,
    store,
    context,
    at: (time) => {
      now = time
    },
  }
}

async function failed(pending: Promise<unknown>): Promise<unknown> {
  return pending.then(
    () => undefined,
    (error: unknown) => error,
  )
}

async function localSubkeys(store: KeyStore): Promise<number> {
  return (await store.loadKeyring(VECTOR_OWNER.userId))?.subkeys.length ?? 0
}

describe('KEY-21 : rotation des sous-clés à 30 jours (ADR 0054, décision 10)', () => {
  it('MSG-50, ADR 0060 (décision 3) : au premier lancement, un compte sans sous-clé X-Wing publiée en publie une', async () => {
    const { server, store, context, at } = await scenario()
    const time = VECTOR_SUBKEY_CREATED_AT + 2 * MINUTE_MS
    at(time)

    await expect(rotateIfDue(context, time)).resolves.toBe('rotated')

    expect(server.calls).toEqual(['readOwnKeys', 'readVault', 'saveVault', 'publishSubkey'])
    expect(server.subkeys.map((subkey) => subkey.kem)).toEqual([
      'DHKEM-X25519-HKDF-SHA256',
      'X-WING',
    ])
    expect(server.subkeys.at(-1)?.ekPublic).toHaveLength(1622)
    expect(server.vault?.vaultVersion).toBe(2)
    expect(await localSubkeys(store)).toBe(2)
  })

  it('KEY-21, MSG-50 : 29 jours et 23 heures après la sous-clé X-Wing publiée, rien n’est créé ni écrit', async () => {
    const { server, store, context, at } = await scenario()
    const published = VECTOR_SUBKEY_CREATED_AT + 2 * MINUTE_MS
    at(published)
    await rotateIfDue(context, published)
    server.calls.length = 0
    const time = published + 30 * DAY_MS - 60 * MINUTE_MS
    at(time)

    await expect(rotateIfDue(context, time)).resolves.toBe('fresh')

    expect(server.calls).toEqual(['readOwnKeys'])
    expect(server.vault?.vaultVersion).toBe(2)
    expect(await localSubkeys(store)).toBe(2)
  })

  it('KEY-21 : à 30 jours, une sous-clé neuve est écrite au coffre puis publiée ; l’ancienne reste au trousseau', async () => {
    const { server, store, context, at } = await scenario()
    at(DUE)

    await expect(rotateIfDue(context, DUE)).resolves.toBe('rotated')

    expect(server.calls).toEqual(['readOwnKeys', 'readVault', 'saveVault', 'publishSubkey'])
    expect(server.vault?.vaultVersion).toBe(2)
    expect(server.subkeys).toHaveLength(2)
    expect(server.subkeys.at(-1)?.createdAt).toBe(DUE)
    expect(server.subkeys.at(-1)?.kem).toBe('X-WING')
    expect(await localSubkeys(store)).toBe(2)
  })

  it('KEY-21 : sans sous-clé publiée encore valide (45 jours passés), une neuve est créée et publiée', async () => {
    const { server, store, context, at } = await scenario()
    const time = VECTOR_SUBKEY_CREATED_AT + 46 * DAY_MS
    at(time)

    await expect(rotateIfDue(context, time)).resolves.toBe('rotated')

    expect(server.subkeys.filter((subkey) => subkey.expiresAt > time)).toHaveLength(1)
    expect(await localSubkeys(store)).toBe(2)
  })

  it('ADR 0029, point 3 : deux onglets sous le verrou des clés, une seule sous-clé publiée', async () => {
    const { server, context, at } = await scenario()
    at(DUE)
    const rotate = () => withLock(KEYS_LOCK, () => rotateIfDue(context, DUE))

    const results = await Promise.all([rotate(), rotate()])

    expect(results.toSorted()).toEqual(['fresh', 'rotated'])
    expect(server.calls.filter((call) => call === 'publishSubkey')).toHaveLength(1)
    expect(server.subkeys).toHaveLength(2)
  })

  it('KEY-32, ADR 0029 (point 11) : un 409 du coffre relit la version écrite ailleurs et refait la rotation', async () => {
    const { server, store, context, at } = await scenario()
    at(DUE)
    const save = server.saveVault.bind(server)
    let first = true
    server.saveVault = (vault) => {
      if (first) {
        first = false
        // Un autre appareil écrit la version 2 juste avant.
        server.vault = VECTOR_NEXT_VAULT
      }
      return save(vault)
    }

    await expect(rotateIfDue(context, DUE)).resolves.toBe('rotated')

    expect(server.vault?.vaultVersion).toBe(3)
    expect(server.subkeys).toHaveLength(2)
    // Les trois sous-clés : celle des vecteurs, celle de l'autre appareil et la neuve.
    expect(await localSubkeys(store)).toBe(3)
  })

  it('KEY-21, ADR 0025 (point 15) : publication refusée (403, trois sous-clés), rien de publié ; la reprise redate sans faire grossir le trousseau', async () => {
    const { server, store, context, at } = await scenario()
    at(DUE)
    const publish = server.publishSubkey.bind(server)
    server.publishSubkey = () => Promise.reject(new ApiError(403, 'FORBIDDEN'))

    expect(await failed(rotateIfDue(context, DUE))).toMatchObject({ status: 403 })
    expect(server.subkeys).toHaveLength(1)
    expect(await localSubkeys(store)).toBe(2)

    server.publishSubkey = publish
    const later = DUE + 10 * MINUTE_MS
    at(later)
    await expect(rotateIfDue(context, later)).resolves.toBe('rotated')

    expect(server.subkeys).toHaveLength(2)
    expect(server.subkeys.at(-1)?.createdAt).toBe(later)
    expect(await localSubkeys(store)).toBe(2)
  })

  it('PROTOCOL.md 5.5, MSG-50 : une sous-clé publiée par un autre appareil est reprise du coffre ; X25519, elle n’évite pas la sous-clé X-Wing', async () => {
    const { server, store, context, at } = await scenario()
    const time = DUE + DAY_MS
    at(time)
    server.vault = VECTOR_NEXT_VAULT
    // La seconde sous-clé du coffre version 2 (ekId B0…BF), publiée hier par l'autre appareil.
    server.subkeys.push({
      ekId: 'sLGys7S1tre4ubq7vL2-vw',
      kem: 'DHKEM-X25519-HKDF-SHA256',
      ekPublic: 'A'.repeat(43),
      createdAt: time - DAY_MS,
      expiresAt: time + 44 * DAY_MS,
      signature: 'A'.repeat(86),
    })

    await expect(rotateIfDue(context, time)).resolves.toBe('rotated')

    // Le coffre relu reprend la sous-clé de l'autre appareil, puis la sous-clé X-Wing s'y ajoute (ADR 0060, décision 3).
    expect(server.calls).toEqual([
      'readOwnKeys',
      'readVault',
      'readVault',
      'saveVault',
      'publishSubkey',
    ])
    expect(server.subkeys.at(-1)?.kem).toBe('X-WING')
    expect(await localSubkeys(store)).toBe(3)
  })

  it('16.1 : un certificat d’une autre clé d’identité arrête la rotation', async () => {
    const { server, context, at } = await scenario()
    at(DUE)
    server.certificate = { ...VECTOR_CERTIFICATE, ikPublic: 'B'.repeat(43) }

    expect(await failed(rotateIfDue(context, DUE))).toBeInstanceOf(ForeignIdentityError)
    expect(server.calls).toEqual(['readOwnKeys'])
  })
})
