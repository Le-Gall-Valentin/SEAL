import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider, useKeyStore } from '@/entities/keyring'
import { useContactsVersion } from '@/entities/contact'
import { useVerifyKey } from './useVerifyKey'

type FakeStore = ReturnType<typeof useKeyStore>
type Entry = NonNullable<Awaited<ReturnType<FakeStore['loadContact']>>>

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const OLD_IK = new Uint8Array(32).fill(2)
const NEW_IK = new Uint8Array(32).fill(9)

function setup(pending: boolean) {
  const entries = new Map<string, Entry>([
    [
      BOB,
      {
        ownerId: ME,
        userId: BOB,
        certSerial: new Uint8Array(16).fill(1),
        ikPublic: OLD_IK,
        notBefore: 0,
        firstSeenAt: 0,
        verifiedAt: null,
        pending: pending
          ? { certSerial: new Uint8Array(16).fill(3), ikPublic: NEW_IK, notBefore: 0, seenAt: 5 }
          : null,
        formerIkPublics: [],
      },
    ],
  ])
  const never = () => Promise.reject(new Error('non attendu'))
  const store: FakeStore = {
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
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
    </QueryClientProvider>
  )
  return { entries, wrapper }
}

function useVerifyAndVersion() {
  return { verify: useVerifyKey(ME), version: useContactsVersion(ME) }
}

describe('features/verify-key : « Marquer comme vérifiée » (KEY-52, ADR 0054 décision 9)', () => {
  it('KEY-52 : la clé montrée devient vérifiée et la version du registre change', async () => {
    const { entries, wrapper } = setup(false)
    const { result } = await renderHook(useVerifyAndVersion, { wrapper })

    await expect(result.current.verify(BOB, OLD_IK)).resolves.toBe(true)

    expect(entries.get(BOB)?.verifiedAt).not.toBeNull()
    await expect.poll(() => result.current.version).toBe(1)
  })

  it('KEY-52 : la clé en attente montrée est adoptée, puis vérifiée', async () => {
    const { entries, wrapper } = setup(true)
    const { result } = await renderHook(useVerifyAndVersion, { wrapper })

    await expect(result.current.verify(BOB, NEW_IK)).resolves.toBe(true)

    expect(entries.get(BOB)?.ikPublic).toEqual(NEW_IK)
    expect(entries.get(BOB)?.pending).toBeNull()
    expect(entries.get(BOB)?.verifiedAt).not.toBeNull()
  })

  it('KEY-52, échec fermé : une autre clé que celle montrée n’est pas vérifiée', async () => {
    const { entries, wrapper } = setup(true)
    const { result } = await renderHook(useVerifyAndVersion, { wrapper })

    await expect(result.current.verify(BOB, OLD_IK)).resolves.toBe(false)

    expect(entries.get(BOB)?.verifiedAt).toBeNull()
    expect(entries.get(BOB)?.pending?.ikPublic).toEqual(NEW_IK)
  })
})
