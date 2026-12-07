import { describe, expect, it } from 'vitest'
import {
  generateRecoveryKey,
  openVault,
  parseRecoveryKey,
  reopenVault,
  vaultFromWire,
} from '@/shared/crypto'
import { ApiError, NetworkError } from '@/shared/lib'
import { StaleVaultError } from './completeKeys'
import { regenerateRecovery } from './regenerateRecovery'
import { InvalidVaultError } from './restoreKeys'
import { VaultTakenError } from './saveVault'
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
const USER_ID = VECTOR_OWNER.userId

/** L'appareil tient le trousseau des vecteurs ; le serveur sert son coffre, en version 1. */
async function scenario() {
  const server = fakeKeysServer(VECTOR_CERTIFICATE, () => NOW)
  server.vault = VECTOR_VAULT
  const store = await pinnedStore()
  await store.saveKeyring(await vectorKeyring())
  return {
    server,
    store,
    context: { api: server, store, owner: VECTOR_OWNER, clock: { now: () => NOW } },
  }
}

/** Le coffre que sert le serveur, tel que l'appareil le lirait. */
function served(server: ReturnType<typeof fakeKeysServer>) {
  if (server.vault === undefined) {
    throw new Error('aucun coffre servi')
  }
  return vaultFromWire(server.vault)
}

async function failed(pending: Promise<unknown>): Promise<unknown> {
  return pending.then(
    () => undefined,
    (error: unknown) => error,
  )
}

describe('KEY-35 : régénération de la clé de récupération (ADR 0054, décision 2)', () => {
  it('KEY-35 : la nouvelle clé ouvre le coffre en version suivante, l’ancienne plus ; l’appareil suit la nouvelle VDK', async () => {
    const { server, store, context } = await scenario()
    const recoveryKey = generateRecoveryKey()

    await regenerateRecovery(context, recoveryKey)

    expect(server.calls).toEqual(['readVault', 'regenerateRecoveryKey'])
    expect(server.vault?.vaultVersion).toBe(2)
    expect(server.vault?.recoveryKeyCreatedAt).toBe(NOW)
    await expect(
      openVault(USER_ID, served(server), parseRecoveryKey(vectorRecoveryKeyText())),
    ).rejects.toMatchObject({ reason: 'key' })
    const opened = await openVault(USER_ID, served(server), recoveryKey)
    const local = await store.loadKeyring(USER_ID)
    expect(local?.identityPublicKey).toEqual(opened.identityPublicKey)
    // La rotation suivante (KEY-32) relit le coffre par la VDK de l'appareil : elle doit être la nouvelle.
    if (local === undefined) {
      throw new Error('trousseau perdu')
    }
    await expect(reopenVault(local, served(server))).resolves.toMatchObject({ userId: USER_ID })
  })

  it('KEY-35, KEY-32 : un 409 relit le coffre écrit entre-temps et le refait sur la version suivante', async () => {
    const { server, store, context } = await scenario()
    const regenerate = server.regenerateRecoveryKey.bind(server)
    let first = true
    server.regenerateRecoveryKey = (vault) => {
      if (first) {
        first = false
        // Une rotation d'un autre onglet écrit la version 2 juste avant.
        server.vault = VECTOR_NEXT_VAULT
      }
      return regenerate(vault)
    }
    const recoveryKey = generateRecoveryKey()

    await regenerateRecovery(context, recoveryKey)

    expect(server.vault?.vaultVersion).toBe(3)
    const opened = await openVault(USER_ID, served(server), recoveryKey)
    expect(opened.subkeys).toHaveLength(2)
    expect((await store.loadKeyring(USER_ID))?.subkeys).toHaveLength(2)
  })

  it('KEY-35 : un 409 qui se répète trois fois abandonne, sans rien enregistrer', async () => {
    const { server, store, context } = await scenario()
    server.regenerateRecoveryKey = () => Promise.resolve('conflict')
    const before = await store.loadKeyring(USER_ID)

    expect(await failed(regenerateRecovery(context, generateRecoveryKey()))).toBeInstanceOf(
      VaultTakenError,
    )

    expect(server.calls.filter((call) => call === 'readVault')).toHaveLength(3)
    expect(await store.loadKeyring(USER_ID)).toEqual(before)
  })

  it('KEY-35, ADR 0034 : le mode sudo fermé remonte REAUTH_REQUIRED sans effet ; la reprise avec la même clé aboutit', async () => {
    const { server, store, context } = await scenario()
    server.closeSudoOnce()
    const recoveryKey = generateRecoveryKey()

    expect(await failed(regenerateRecovery(context, recoveryKey))).toMatchObject({
      status: 403,
      code: 'REAUTH_REQUIRED',
    })
    expect(server.vault).toEqual(VECTOR_VAULT)
    const kept = await store.loadKeyring(USER_ID)
    if (kept === undefined) {
      throw new Error('trousseau perdu')
    }
    await expect(reopenVault(kept, served(server))).resolves.toBeDefined()

    await regenerateRecovery(context, recoveryKey)

    await expect(openVault(USER_ID, served(server), recoveryKey)).resolves.toBeDefined()
  })

  it('KEY-35 : réponse perdue après l’écriture, le coffre relu s’ouvre par la nouvelle clé : l’appareil l’adopte', async () => {
    const { server, store, context } = await scenario()
    server.fail('regenerateRecoveryKey', 'after')
    const recoveryKey = generateRecoveryKey()

    await regenerateRecovery(context, recoveryKey)

    expect(server.vault?.vaultVersion).toBe(2)
    const local = await store.loadKeyring(USER_ID)
    if (local === undefined) {
      throw new Error('trousseau perdu')
    }
    await expect(reopenVault(local, served(server))).resolves.toBeDefined()
  })

  it('KEY-35 : réponse perdue et relecture ratée, l’échec remonte ; la relance avec la même clé adopte sans réécrire', async () => {
    const { server, store, context } = await scenario()
    const regenerate = server.regenerateRecoveryKey.bind(server)
    server.regenerateRecoveryKey = (vault) => {
      server.fail('readVault', 'before')
      return regenerate(vault)
    }
    server.fail('regenerateRecoveryKey', 'after')
    const recoveryKey = generateRecoveryKey()

    expect(await failed(regenerateRecovery(context, recoveryKey))).toBeInstanceOf(NetworkError)
    expect(server.vault?.vaultVersion).toBe(2)

    server.regenerateRecoveryKey = regenerate
    server.calls.length = 0
    await regenerateRecovery(context, recoveryKey)

    expect(server.calls).toEqual(['readVault'])
    expect(server.vault?.vaultVersion).toBe(2)
    const local = await store.loadKeyring(USER_ID)
    if (local === undefined) {
      throw new Error('trousseau perdu')
    }
    await expect(reopenVault(local, served(server))).resolves.toBeDefined()
  })

  it('KEY-35 : un échec réseau avant l’écriture remonte, rien n’a changé', async () => {
    const { server, store, context } = await scenario()
    server.fail('regenerateRecoveryKey', 'before')
    const before = await store.loadKeyring(USER_ID)

    expect(await failed(regenerateRecovery(context, generateRecoveryKey()))).toBeInstanceOf(
      NetworkError,
    )

    expect(server.vault).toEqual(VECTOR_VAULT)
    expect(await store.loadKeyring(USER_ID)).toEqual(before)
  })

  it('KEY-35 : un refus 4xx remonte tel quel, sans adopter quoi que ce soit', async () => {
    const { server, context } = await scenario()
    server.regenerateRecoveryKey = () => Promise.reject(new ApiError(404, 'KEY_NOT_FOUND'))

    expect(await failed(regenerateRecovery(context, generateRecoveryKey()))).toMatchObject({
      status: 404,
    })
    // Le refus prouve que rien n'a été écrit : aucune relecture.
    expect(server.calls).toEqual(['readVault'])
  })

  it('KEY-35 : sans coffre enregistré, il n’y a rien à régénérer', async () => {
    const { server, context } = await scenario()
    server.vault = undefined

    expect(await failed(regenerateRecovery(context, generateRecoveryKey()))).toBeInstanceOf(
      InvalidVaultError,
    )
    expect(server.calls).toEqual(['readVault'])
  })

  it('PROTOCOL.md 5.5, échec fermé : un coffre que la VDK de l’appareil ne lit pas n’est pas rechiffré', async () => {
    const { server, context } = await scenario()
    server.vault = { ...VECTOR_VAULT, blob: 'C'.repeat(22) }

    expect(await failed(regenerateRecovery(context, generateRecoveryKey()))).toBeInstanceOf(
      StaleVaultError,
    )
    expect(server.calls).toEqual(['readVault'])
  })

  it('KEY-35 : sans trousseau sur l’appareil, rien n’est lu ni envoyé', async () => {
    const { server, context } = await scenario()
    const empty = await pinnedStore()

    expect(
      await failed(regenerateRecovery({ ...context, store: empty }, generateRecoveryKey())),
    ).toBeInstanceOf(StaleVaultError)
    expect(server.calls).toEqual([])
  })
})
