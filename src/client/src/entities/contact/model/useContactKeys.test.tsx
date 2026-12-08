import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring/@x/contact'
import type { ContactEntry, KeyStore } from '@/shared/crypto'
import { useContactRegistry } from './useContactRegistry'
import { useContactKeys } from './useContactKeys'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CAROL = '0192f7a1-0000-7000-8000-0000000000c1'
const OLD_IK = new Uint8Array(32).fill(2)
const NEW_IK = new Uint8Array(32).fill(9)

function entry(userId: string, pending: boolean, verifiedAt: number | null = null): ContactEntry {
  return {
    ownerId: ME,
    userId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: OLD_IK,
    notBefore: 0,
    firstSeenAt: 0,
    verifiedAt,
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

describe('KEY-52 : état de la clé de chaque contact, pour le panneau, l’en-tête et les membres (ADR 0054)', () => {
  it('KEY-52 : vérifiée, non vérifiée ou modifiée ; la clé montrée est celle en attente quand elle existe ; un inconnu est absent', async () => {
    const wrapper = setup(
      new Map([
        [BOB, entry(BOB, false, 7)],
        [CAROL, entry(CAROL, true, 7)],
        [ME, entry(ME, false)],
      ]),
    )
    const UNKNOWN = '0192f7a1-0000-7000-8000-0000000000d1'

    const { result } = await renderHook(() => useContactKeys(ME, [BOB, CAROL, ME, UNKNOWN]), {
      wrapper,
    })

    await expect.poll(() => result.current.size).toBe(3)
    expect(result.current.get(BOB)).toEqual({ status: 'verified', ikPublic: OLD_IK })
    expect(result.current.get(CAROL)).toEqual({ status: 'changed', ikPublic: NEW_IK })
    expect(result.current.get(ME)).toEqual({ status: 'unverified', ikPublic: OLD_IK })
    expect(result.current.has(UNKNOWN)).toBe(false)
  })

  it('KEY-52 : « Marquer comme vérifiée » se voit aussitôt, sans requête', async () => {
    const wrapper = setup(new Map([[BOB, entry(BOB, true)]]))
    const { result } = await renderHook(
      () => ({ keys: useContactKeys(ME, [BOB]), registry: useContactRegistry(ME) }),
      { wrapper },
    )
    await expect.poll(() => result.current.keys.get(BOB)?.status).toBe('changed')

    await result.current.registry.markVerified(BOB, NEW_IK)

    await expect
      .poll(() => result.current.keys.get(BOB))
      .toEqual({ status: 'verified', ikPublic: NEW_IK })
  })

  it('KEY-52, ADR 0054 (décision 13) : la première clé observée d’un contact se voit aussitôt, sans requête', async () => {
    const wrapper = setup(new Map())
    const { result } = await renderHook(
      () => ({ keys: useContactKeys(ME, [BOB]), registry: useContactRegistry(ME) }),
      { wrapper },
    )
    await expect.poll(() => result.current.keys.size).toBe(0)

    await result.current.registry.observe(BOB, {
      certSerial: new Uint8Array(16).fill(1),
      ikPublic: OLD_IK,
      notBefore: 0,
    })

    await expect
      .poll(() => result.current.keys.get(BOB))
      .toEqual({ status: 'unverified', ikPublic: OLD_IK })
  })
})
