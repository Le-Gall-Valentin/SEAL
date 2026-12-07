import { describe, expect, it } from 'vitest'
import type { ContactEntry, KeyStore } from '@/shared/crypto'
import { createContactRegistry } from './contactRegistry'

const OWNER = '0192f7a1-ffff-7000-8000-00000000a11c'
const USER = '0192f7a1-ffff-7000-8000-000000000b0b'
const key = (ik: number, notBefore = 1_764_400_000_000) => ({
  certSerial: new Uint8Array(16).fill(1),
  ikPublic: new Uint8Array(32).fill(ik),
  notBefore,
})

function memoryStore(): KeyStore & { readonly entries: Map<string, ContactEntry> } {
  const entries = new Map<string, ContactEntry>()
  const never = () => Promise.reject(new Error('hors sujet'))
  return {
    entries,
    loadKeyring: never,
    saveKeyring: never,
    loadCertificate: never,
    loadAuthority: never,
    loadContact: (_ownerId, userId) => Promise.resolve(entries.get(userId)),
    updateContact: (_ownerId, userId, change) => {
      const next = change(entries.get(userId))
      entries.set(userId, next)
      return Promise.resolve(next)
    },
    loadGroupHead: () => Promise.resolve(undefined),
    advanceGroupHead: () => Promise.resolve(),
    close: () => undefined,
  }
}

describe('entities/contact : registre sur le trousseau (KEY-50, KEY-51)', () => {
  it('ADR 0047 décision 9 : le registre écrit sous son compte local', async () => {
    const store = memoryStore()
    const owners: string[] = []
    const registry = createContactRegistry(
      {
        ...store,
        updateContact: (ownerId, userId, change) => (
          owners.push(ownerId),
          store.updateContact(ownerId, userId, change)
        ),
      },
      OWNER,
      () => 1000,
    )

    await registry.observe(USER, key(1))

    expect(owners).toEqual([OWNER])
    expect(store.entries.get(USER)?.ownerId).toBe(OWNER)
  })

  it('KEY-50 : observer écrit l’entrée et rend le verdict ; relire la rend', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)

    await expect(registry.observe(USER, key(1))).resolves.toBe('first')
    await expect(registry.observe(USER, key(1))).resolves.toBe('known')
    await expect(registry.observe(USER, key(2))).resolves.toBe('changed')
    await expect(registry.load(USER)).resolves.toMatchObject({ firstSeenAt: 1000 })
  })

  it('KEY-51 : accepter adopte la clé en attente ; un inconnu ne crée rien', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)
    await registry.observe(USER, key(1))
    await registry.observe(USER, key(2))

    await registry.accept(USER, key(2).ikPublic)
    await registry.accept('0192f7a1-ffff-7000-8000-00000000c0c0', key(2).ikPublic)

    expect(store.entries.get(USER)?.ikPublic).toEqual(key(2).ikPublic)
    expect(store.entries.size).toBe(1)
    await expect(registry.observe(USER, key(2))).resolves.toBe('known')
  })

  it('KEY-51 : sendBlocked lit l’entrée enregistrée', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)
    await registry.observe(USER, key(1))
    const seen = store.entries.get(USER)
    if (seen === undefined) throw new Error('entrée attendue')
    store.entries.set(USER, { ...seen, verifiedAt: 5 })
    await registry.observe(USER, key(2))

    await expect(registry.sendBlocked(USER)).resolves.toBe(true)
  })

  it('KEY-51 : accepter ne vaut que pour la clé montrée ; une autre clé arrivée entre-temps reste en attente', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)
    await registry.observe(USER, key(1))
    await registry.observe(USER, key(2, 1_764_400_000_100))
    await registry.observe(USER, key(3, 1_764_400_000_200))

    await expect(registry.accept(USER, key(2).ikPublic)).resolves.toBe(false)

    expect(store.entries.get(USER)?.ikPublic).toEqual(key(1).ikPublic)
    expect(store.entries.get(USER)?.pending?.ikPublic).toEqual(key(3).ikPublic)
    await expect(registry.accept(USER, key(3).ikPublic)).resolves.toBe(true)
    expect(store.entries.get(USER)?.ikPublic).toEqual(key(3).ikPublic)
  })

  it('KEY-51 : compare rend le verdict sans rien écrire', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)

    await expect(registry.compare(USER, key(1))).resolves.toBe('first')
    expect(store.entries.size).toBe(0)
    await registry.observe(USER, key(1))
    await expect(registry.compare(USER, key(2))).resolves.toBe('changed')
    expect(store.entries.get(USER)?.pending).toBeNull()
  })

  it('ADR 0047 décision 8 : sous un certificat révoqué depuis, un contact sans entrée compare en changed, sans rien écrire', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)

    await expect(registry.compare(USER, key(1), true)).resolves.toBe('changed')
    await expect(registry.compare(USER, key(1))).resolves.toBe('first')
    expect(store.entries.size).toBe(0)
  })

  it('ADR 0052 décision 2 : compareHistoric juge une clé sous un certificat révoqué depuis, sans rien écrire', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 1000)

    await expect(registry.compareHistoric(USER, key(1), 500)).resolves.toBe('first')
    expect(store.entries.size).toBe(0)
    await registry.observe(USER, key(1))
    await expect(registry.compareHistoric(USER, key(2), 500)).resolves.toBe('known')
    await expect(registry.compareHistoric(USER, key(2), 1000)).resolves.toBe('changed')
    expect(store.entries.get(USER)?.pending).toBeNull()
  })

  it('KEY-52, ADR 0054 (décision 9) : markVerified adopte la clé montrée en attente, puis pose verifiedAt', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 42)
    await registry.observe(USER, key(1))
    await registry.observe(USER, key(2, 1_764_400_000_100))

    await expect(registry.markVerified(USER, key(1).ikPublic)).resolves.toBe(false)
    await expect(registry.markVerified(USER, key(2).ikPublic)).resolves.toBe(true)
    expect(store.entries.get(USER)).toMatchObject({
      ikPublic: key(2).ikPublic,
      verifiedAt: 42,
      pending: null,
    })
  })

  it('KEY-52 : markVerified sur un inconnu ne crée rien', async () => {
    const store = memoryStore()
    const registry = createContactRegistry(store, OWNER, () => 42)

    await expect(registry.markVerified(USER, key(1).ikPublic)).resolves.toBe(false)
    expect(store.entries.size).toBe(0)
  })
})
