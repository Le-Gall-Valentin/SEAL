import { describe, expect, it } from 'vitest'
import { bindSubkey, KEM, type KeyStore, XWING_KEM } from '@/shared/crypto'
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
  VECTOR_XWING_NEXT_SUBKEY,
  VECTOR_XWING_NEXT_VAULT,
  VECTOR_XWING_VAULT,
  vectorKeyring,
  vectorXWingKeyring,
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

/**
 * Trousseau d'un compte neuf (xwing.json : X25519 de transition et X-Wing) publié une minute après la création de ses
 * sous-clés, comme à la première connexion (MSG-50, ADR 0060 décision 10).
 */
async function scenario(): Promise<Scenario> {
  return started(VECTOR_XWING_VAULT, async (context) => {
    await context.store.saveKeyring(await vectorXWingKeyring())
    await completeKeys(context)
  })
}

/** MSG-50 : trousseau d'avant X-Wing (vault.json), dont l'ancienne version a publié la sous-clé X25519. */
async function legacyScenario(): Promise<Scenario> {
  return started(VECTOR_VAULT, async ({ store }, server) => {
    const keyring = await vectorKeyring()
    await store.saveKeyring(keyring)
    const ekId = keyring.subkeys[0]?.ekId ?? new Uint8Array()
    server.certificate = VECTOR_CERTIFICATE
    await server.publishSubkey(await bindSubkey(keyring, VECTOR_CERTIFICATE.serial, ekId))
  })
}

async function started(
  vault: FakeKeysServer['vault'],
  setup: (context: KeysContext, server: FakeKeysServer) => Promise<void>,
): Promise<Scenario> {
  let now = VECTOR_SUBKEY_CREATED_AT + MINUTE_MS
  const clock = () => now
  const server = fakeKeysServer(VECTOR_CERTIFICATE, clock)
  server.vault = vault
  const store = await pinnedStore()
  const context = { api: server, store, owner: VECTOR_OWNER, clock: { now: clock } }
  await setup(context, server)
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
    const { server, store, context, at } = await legacyScenario()
    const time = VECTOR_SUBKEY_CREATED_AT + 2 * MINUTE_MS
    at(time)

    await expect(rotateIfDue(context, time)).resolves.toBe('rotated')

    expect(server.calls).toEqual(['readOwnKeys', 'readVault', 'saveVault', 'publishSubkey'])
    expect(server.subkeys.map((subkey) => subkey.kem)).toEqual([KEM, XWING_KEM])
    expect(server.subkeys.at(-1)?.ekPublic).toHaveLength(1622)
    expect(server.vault?.vaultVersion).toBe(2)
    expect(await localSubkeys(store)).toBe(2)
  })

  it('KEY-21 : à 29 jours et 23 heures, rien n’est créé ni écrit', async () => {
    const { server, store, context, at } = await scenario()
    const time = DUE - 60 * MINUTE_MS
    at(time)

    await expect(rotateIfDue(context, time)).resolves.toBe('fresh')

    expect(server.calls).toEqual(['readOwnKeys'])
    expect(server.vault?.vaultVersion).toBe(1)
    expect(await localSubkeys(store)).toBe(2)
  })

  it('KEY-21 : à 30 jours, une sous-clé neuve est écrite au coffre puis publiée ; l’ancienne reste au trousseau', async () => {
    const { server, store, context, at } = await scenario()
    at(DUE)

    await expect(rotateIfDue(context, DUE)).resolves.toBe('rotated')

    expect(server.calls).toEqual(['readOwnKeys', 'readVault', 'saveVault', 'publishSubkey'])
    expect(server.vault?.vaultVersion).toBe(2)
    expect(server.subkeys).toHaveLength(3)
    expect(server.subkeys.at(-1)?.createdAt).toBe(DUE)
    expect(server.subkeys.at(-1)?.kem).toBe(XWING_KEM)
    expect(await localSubkeys(store)).toBe(3)
  })

  it('KEY-21 : sans sous-clé publiée encore valide (45 jours passés), une neuve est créée et publiée', async () => {
    const { server, store, context, at } = await scenario()
    const time = VECTOR_SUBKEY_CREATED_AT + 46 * DAY_MS
    at(time)

    await expect(rotateIfDue(context, time)).resolves.toBe('rotated')

    expect(server.subkeys.filter((subkey) => subkey.expiresAt > time)).toHaveLength(1)
    expect(await localSubkeys(store)).toBe(3)
  })

  it('ADR 0029, point 3 : deux onglets sous le verrou des clés, une seule sous-clé publiée', async () => {
    const { server, context, at } = await scenario()
    at(DUE)
    const rotate = () => withLock(KEYS_LOCK, () => rotateIfDue(context, DUE))

    const results = await Promise.all([rotate(), rotate()])

    expect(results.toSorted()).toEqual(['fresh', 'rotated'])
    expect(server.calls.filter((call) => call === 'publishSubkey')).toHaveLength(1)
    expect(server.subkeys).toHaveLength(3)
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
        server.vault = VECTOR_XWING_NEXT_VAULT
      }
      return save(vault)
    }

    await expect(rotateIfDue(context, DUE)).resolves.toBe('rotated')

    expect(server.vault?.vaultVersion).toBe(3)
    expect(server.subkeys).toHaveLength(3)
    // Les quatre sous-clés : les deux du compte neuf, celle de l'autre appareil et la neuve.
    expect(await localSubkeys(store)).toBe(4)
  })

  it('KEY-21, ADR 0025 (point 15) : publication refusée (403, trois sous-clés), rien de publié ; la reprise redate sans faire grossir le trousseau', async () => {
    const { server, store, context, at } = await scenario()
    at(DUE)
    const publish = server.publishSubkey.bind(server)
    server.publishSubkey = () => Promise.reject(new ApiError(403, 'FORBIDDEN'))

    expect(await failed(rotateIfDue(context, DUE))).toMatchObject({ status: 403 })
    expect(server.subkeys).toHaveLength(2)
    expect(await localSubkeys(store)).toBe(3)

    server.publishSubkey = publish
    const later = DUE + 10 * MINUTE_MS
    at(later)
    await expect(rotateIfDue(context, later)).resolves.toBe('rotated')

    expect(server.subkeys).toHaveLength(3)
    expect(server.subkeys.at(-1)?.createdAt).toBe(later)
    expect(await localSubkeys(store)).toBe(3)
  })

  it('PROTOCOL.md 5.5, MSG-50 : une sous-clé X-Wing publiée par un autre appareil est reprise du coffre, sans rotation', async () => {
    const { server, store, context, at } = await scenario()
    const time = DUE + DAY_MS
    at(time)
    server.vault = VECTOR_XWING_NEXT_VAULT
    server.subkeys.push({
      ekId: VECTOR_XWING_NEXT_SUBKEY.ekId,
      kem: XWING_KEM,
      ekPublic: 'A'.repeat(1622),
      createdAt: time - DAY_MS,
      expiresAt: time + 44 * DAY_MS,
      signature: 'A'.repeat(86),
    })

    await expect(rotateIfDue(context, time)).resolves.toBe('fresh')

    expect(server.calls).toEqual(['readOwnKeys', 'readVault'])
    expect(await localSubkeys(store)).toBe(3)
  })

  it('PROTOCOL.md 5.5, MSG-50 : une sous-clé publiée par un autre appareil est reprise du coffre ; X25519, elle n’évite pas la sous-clé X-Wing', async () => {
    const { server, store, context, at } = await legacyScenario()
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
    expect(server.subkeys.at(-1)?.kem).toBe(XWING_KEM)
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
