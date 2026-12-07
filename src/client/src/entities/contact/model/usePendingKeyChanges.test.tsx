import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring/@x/contact'
import type { ContactEntry, KeyStore } from '@/shared/crypto'
import { useContactsVersion } from './contactsVersion'
import { useContactRegistry } from './useContactRegistry'
import { usePendingKeyChanges } from './usePendingKeyChanges'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CAROL = '0192f7a1-0000-7000-8000-0000000000c1'
const OLD_IK = new Uint8Array(32).fill(2)
const NEW_IK = new Uint8Array(32).fill(9)

function entry(userId: string, pending: boolean): ContactEntry {
  return {
    ownerId: ME,
    userId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: OLD_IK,
    notBefore: 0,
    firstSeenAt: 0,
    verifiedAt: null,
    pending: pending
      ? { certSerial: new Uint8Array(16).fill(3), ikPublic: NEW_IK, notBefore: 0, seenAt: 5 }
      : null,
    formerIkPublics: [],
  }
}

function setup(entries: Map<string, ContactEntry>) {
  const never = () => Promise.reject(new Error('non attendu'))
  const store: KeyStore = {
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
  const client = new QueryClient()
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
    </QueryClientProvider>
  )
}

describe('entities/contact : nouvelles clés en attente (KEY-51, ADR 0048 décision 11)', () => {
  it('KEY-51 : les membres dont une nouvelle clé attend l’acceptation, dans l’ordre donné, avec cette clé', async () => {
    const wrapper = setup(
      new Map([
        [BOB, entry(BOB, true)],
        [CAROL, entry(CAROL, false)],
      ]),
    )

    const { result } = await renderHook(() => usePendingKeyChanges(ME, [CAROL, BOB, ME]), {
      wrapper,
    })

    await expect.poll(() => [...result.current]).toEqual([[BOB, NEW_IK]])
  })

  it('KEY-51 : une acceptation ou une nouvelle clé observée met la liste à jour', async () => {
    const wrapper = setup(
      new Map([
        [BOB, entry(BOB, true)],
        [CAROL, entry(CAROL, false)],
      ]),
    )
    const { result } = await renderHook(
      () => ({
        pending: usePendingKeyChanges(ME, [BOB, CAROL]),
        registry: useContactRegistry(ME),
      }),
      { wrapper },
    )
    await expect.poll(() => [...result.current.pending.keys()]).toEqual([BOB])

    await result.current.registry.accept(BOB, NEW_IK)
    await expect.poll(() => [...result.current.pending.keys()]).toEqual([])

    await result.current.registry.observe(CAROL, {
      certSerial: new Uint8Array(16).fill(4),
      ikPublic: NEW_IK,
      notBefore: 0,
    })
    await expect.poll(() => [...result.current.pending.keys()]).toEqual([CAROL])
  })

  it('KEY-51 : revoir la même clé en attente ne change pas la version du registre', async () => {
    const wrapper = setup(new Map([[BOB, entry(BOB, true)]]))
    const { result } = await renderHook(
      () => ({ version: useContactsVersion(ME), registry: useContactRegistry(ME) }),
      { wrapper },
    )
    const seen = { certSerial: new Uint8Array(16).fill(3), ikPublic: NEW_IK, notBefore: 0 }

    await result.current.registry.observe(BOB, seen)
    await result.current.registry.observe(BOB, seen)

    expect(result.current.version).toBe(0)
  })

  it('KEY-52 : marquer une clé comme vérifiée change la version du registre ; une autre clé ne change rien', async () => {
    const wrapper = setup(new Map([[BOB, entry(BOB, false)]]))
    const { result } = await renderHook(
      () => ({ version: useContactsVersion(ME), registry: useContactRegistry(ME) }),
      { wrapper },
    )

    await expect(result.current.registry.markVerified(BOB, NEW_IK)).resolves.toBe(false)
    expect(result.current.version).toBe(0)
    await expect(result.current.registry.markVerified(BOB, OLD_IK)).resolves.toBe(true)
    await expect.poll(() => result.current.version).toBe(1)
  })
})
