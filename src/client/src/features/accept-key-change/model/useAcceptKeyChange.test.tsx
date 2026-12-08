import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring'
import type { ContactEntry, KeyStore } from '@/shared/crypto'
import { useAcceptKeyChange } from './useAcceptKeyChange'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const NEW_IK = new Uint8Array(32).fill(9)

function setup() {
  const entries = new Map<string, ContactEntry>([
    [
      BOB,
      {
        ownerId: ME,
        userId: BOB,
        certSerial: new Uint8Array(16).fill(1),
        ikPublic: new Uint8Array(32).fill(2),
        notBefore: 0,
        firstSeenAt: 0,
        verifiedAt: null,
        pending: {
          certSerial: new Uint8Array(16).fill(3),
          ikPublic: NEW_IK,
          notBefore: 0,
          seenAt: 5,
        },
        formerIkPublics: [],
      },
    ],
  ])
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
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
    </QueryClientProvider>
  )
  return { entries, wrapper }
}

describe('features/accept-key-change : acceptation d’une nouvelle clé (KEY-51, ADR 0047 décision 12)', () => {
  it('KEY-51 : la clé montrée est adoptée, puis les messages de l’émetteur sont rejugés', async () => {
    const { entries, wrapper } = setup()
    const rejudge = vi.fn()
    const { result } = await renderHook(() => useAcceptKeyChange(ME, rejudge), { wrapper })

    await expect(result.current(BOB, NEW_IK)).resolves.toBe(true)

    expect(entries.get(BOB)?.ikPublic).toEqual(NEW_IK)
    expect(rejudge).toHaveBeenCalledExactlyOnceWith(BOB)
  })

  it('KEY-51 : une autre clé que celle en attente n’est pas adoptée, et rien n’est rejugé', async () => {
    const { entries, wrapper } = setup()
    const rejudge = vi.fn()
    const { result } = await renderHook(() => useAcceptKeyChange(ME, rejudge), { wrapper })

    await expect(result.current(BOB, new Uint8Array(32).fill(7))).resolves.toBe(false)

    expect(entries.get(BOB)?.pending?.ikPublic).toEqual(NEW_IK)
    expect(rejudge).not.toHaveBeenCalled()
  })
})
