import { describe, expect, it } from 'vitest'
import {
  generateRecoveryKey,
  parseRecoveryKey,
  reopenVault,
  VaultOpenError,
  vaultFromWire,
} from '@/shared/crypto'
import { regenerateRecovery } from './regenerateRecovery'
import { InvalidVaultError, restoreKeys, WrongRecoveryKeyError } from './restoreKeys'
import { fakeKeysServer } from './testing/fakeKeysServer'
import {
  pinnedStore,
  VECTOR_CERTIFICATE,
  VECTOR_NEXT_VAULT,
  VECTOR_OWNER,
  VECTOR_SUBKEY_CREATED_AT,
  VECTOR_VAULT,
  vectorKeyring,
  vectorRecoveryKeyText,
} from './testing/keyVectors'

const NOW = VECTOR_SUBKEY_CREATED_AT + 60_000
const DAY_MS = 86_400_000

/** La seconde sous-clé du coffre version 2 (ekId B0…BF), telle que le serveur la sert. */
const SECOND_SUBKEY = {
  ekId: 'sLGys7S1tre4ubq7vL2-vw',
  kem: 'DHKEM-X25519-HKDF-SHA256' as const,
  ekPublic: 'A'.repeat(43),
  createdAt: NOW,
  expiresAt: NOW + 45 * DAY_MS,
  signature: 'A'.repeat(86),
}

async function scenario() {
  const server = fakeKeysServer(VECTOR_CERTIFICATE, () => NOW)
  server.vault = VECTOR_VAULT
  const store = await pinnedStore()
  return {
    server,
    store,
    context: { api: server, store, owner: VECTOR_OWNER, clock: { now: () => NOW } },
  }
}

async function failed(pending: Promise<unknown>): Promise<unknown> {
  return pending.then(
    () => undefined,
    (error: unknown) => error,
  )
}

describe('KEY-33 : restauration du trousseau sur un nouvel appareil (Restauration-Appareil)', () => {
  it('KEY-33 : la bonne clé de récupération ouvre le coffre et enregistre le trousseau, sans rien envoyer d’elle', async () => {
    const { server, store, context } = await scenario()
    server.certificate = VECTOR_CERTIFICATE

    await restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))

    expect(server.calls).toEqual(['readVault', 'readOwnKeys'])
    const restored = await store.loadKeyring(VECTOR_OWNER.userId)
    expect(restored?.subkeys).toHaveLength(1)
    await expect(store.loadCertificate(VECTOR_OWNER.userId)).resolves.toBeUndefined()
  })

  it('KEY-33 : sans certificat publié, le trousseau restauré s’enregistre ; la garde publiera l’identité', async () => {
    const { store, context } = await scenario()

    await restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))

    await expect(store.loadKeyring(VECTOR_OWNER.userId)).resolves.toBeDefined()
  })

  it('KEY-33 : une autre clé de récupération est refusée comme telle, sans rien enregistrer', async () => {
    const { store, context } = await scenario()

    expect(await failed(restoreKeys(context, generateRecoveryKey()))).toBeInstanceOf(
      WrongRecoveryKeyError,
    )
    await expect(store.loadKeyring(VECTOR_OWNER.userId)).resolves.toBeUndefined()
  })

  it('KEY-33, 16.1 : un certificat d’une autre clé d’identité que celle du coffre refuse le coffre', async () => {
    const { server, store, context } = await scenario()
    server.certificate = { ...VECTOR_CERTIFICATE, ikPublic: 'A'.repeat(43) }

    expect(
      await failed(restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))),
    ).toBeInstanceOf(InvalidVaultError)
    await expect(store.loadKeyring(VECTOR_OWNER.userId)).resolves.toBeUndefined()
  })

  it('PROTOCOL.md 5.3 : un ancien coffre rejoué, sans une sous-clé publiée, est refusé ; la version qui l’a s’ouvre', async () => {
    const replayed = await scenario()
    replayed.server.certificate = VECTOR_CERTIFICATE
    replayed.server.subkeys = [SECOND_SUBKEY]

    expect(
      await failed(restoreKeys(replayed.context, parseRecoveryKey(vectorRecoveryKeyText()))),
    ).toBeInstanceOf(InvalidVaultError)
    await expect(replayed.store.loadKeyring(VECTOR_OWNER.userId)).resolves.toBeUndefined()

    const current = await scenario()
    current.server.vault = VECTOR_NEXT_VAULT
    current.server.certificate = VECTOR_CERTIFICATE
    current.server.subkeys = [SECOND_SUBKEY]
    await restoreKeys(current.context, parseRecoveryKey(vectorRecoveryKeyText()))
    expect((await current.store.loadKeyring(VECTOR_OWNER.userId))?.subkeys).toHaveLength(2)
  })

  it('KEY-33 : un coffre absent ou altéré est refusé comme invalide', async () => {
    const absent = await scenario()
    absent.server.vault = undefined
    expect(
      await failed(restoreKeys(absent.context, parseRecoveryKey(vectorRecoveryKeyText()))),
    ).toBeInstanceOf(InvalidVaultError)

    const altered = await scenario()
    altered.server.vault = { ...VECTOR_VAULT, vaultVersion: 2 }
    expect(
      await failed(restoreKeys(altered.context, parseRecoveryKey(vectorRecoveryKeyText()))),
    ).toBeInstanceOf(InvalidVaultError)
  })

  it('ADR 0029, ADR 0054 (décision 11) : un trousseau restauré par un autre onglet, dont la VDK ouvre le coffre, est gardé', async () => {
    const { server, context } = await scenario()
    await restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))
    server.calls.length = 0

    // Une autre clé serait refusée si le coffre se rouvrait par elle : le trousseau présent est gardé tel quel.
    await restoreKeys(context, generateRecoveryKey())

    expect(server.calls).toEqual(['readVault'])
  })

  it('KEY-35, ADR 0054 (décision 11) : un trousseau dont la VDK n’ouvre plus le coffre est remplacé par celui que rouvre la nouvelle clé', async () => {
    const { server, store, context } = await scenario()
    await restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))
    const elsewhere = await pinnedStore()
    await elsewhere.saveKeyring(await vectorKeyring())
    const recoveryKey = generateRecoveryKey()
    await regenerateRecovery({ ...context, store: elsewhere }, recoveryKey)
    const stale = await store.loadKeyring(VECTOR_OWNER.userId)
    if (stale === undefined || server.vault === undefined) {
      throw new Error('scénario incomplet')
    }
    await expect(reopenVault(stale, vaultFromWire(server.vault))).rejects.toBeInstanceOf(
      VaultOpenError,
    )

    await restoreKeys(context, recoveryKey)

    const restored = await store.loadKeyring(VECTOR_OWNER.userId)
    if (restored === undefined) {
      throw new Error('trousseau perdu')
    }
    expect(restored.identityPublicKey).toEqual(stale.identityPublicKey)
    await expect(reopenVault(restored, vaultFromWire(server.vault))).resolves.toBeDefined()
  })

  it('KEY-33, ADR 0054 (décision 11) : sur un trousseau périmé, une autre clé est refusée et le trousseau reste', async () => {
    const { server, store, context } = await scenario()
    await restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))
    const elsewhere = await pinnedStore()
    await elsewhere.saveKeyring(await vectorKeyring())
    await regenerateRecovery({ ...context, store: elsewhere }, generateRecoveryKey())
    server.calls.length = 0

    expect(await failed(restoreKeys(context, generateRecoveryKey()))).toBeInstanceOf(
      WrongRecoveryKeyError,
    )
    const kept = await store.loadKeyring(VECTOR_OWNER.userId)
    if (kept === undefined || server.vault === undefined) {
      throw new Error('trousseau perdu')
    }
    await expect(reopenVault(kept, vaultFromWire(server.vault))).rejects.toBeInstanceOf(
      VaultOpenError,
    )
  })

  it('PROTOCOL.md 5.3, ADR 0054 (décision 16) : un trousseau présent n’est pas remplacé par un ancien coffre qui perd ses sous-clés', async () => {
    const { server, store, context } = await scenario()
    server.vault = VECTOR_NEXT_VAULT
    server.subkeys = [SECOND_SUBKEY]
    await restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))
    expect((await store.loadKeyring(VECTOR_OWNER.userId))?.subkeys).toHaveLength(2)
    // Serveur compromis : la version 1, sans la seconde sous-clé, et aucune sous-clé servie.
    server.vault = VECTOR_VAULT
    server.subkeys = []

    expect(
      await failed(restoreKeys(context, parseRecoveryKey(vectorRecoveryKeyText()))),
    ).toBeInstanceOf(InvalidVaultError)
    expect((await store.loadKeyring(VECTOR_OWNER.userId))?.subkeys).toHaveLength(2)
  })
})
