import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useContactKeys } from '@/entities/contact'
import { KeyStoreProvider, useKeyStore } from '@/entities/keyring'
import { type IMessagesApi, MessagesApiProvider } from '@/entities/message'
import { useObservedContactKey } from './useObservedContactKey'

type FakeStore = ReturnType<typeof useKeyStore>
type Entry = NonNullable<Awaited<ReturnType<FakeStore['loadContact']>>>
type Choose = NonNullable<Parameters<typeof useObservedContactKey>[2]>

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const BOB_IK = new Uint8Array(32).fill(4)
const SERVED = { certificate: {}, subkeys: [] } as unknown as Awaited<
  ReturnType<IMessagesApi['userKeys']>
>

function setup(served: typeof SERVED | undefined) {
  const entries = new Map<string, Entry>()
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
  const userKeys = vi.fn(() => Promise.resolve(served))
  const messages = { userKeys } as unknown as IMessagesApi
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <KeyStoreProvider api={store}>
        <MessagesApiProvider api={messages}>{children}</MessagesApiProvider>
      </KeyStoreProvider>
    </QueryClientProvider>
  )
  return { entries, userKeys, wrapper }
}

const choose: Choose = (_store, _served, recipientId) =>
  Promise.resolve({
    recipientId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: BOB_IK,
    notBefore: 0,
    ekId: new Uint8Array(16),
    ekPublic: new Uint8Array(32),
  })

describe('KEY-52 : clé du contact lue à l’ouverture d’une directe (ADR 0054, décision 13)', () => {
  it('KEY-52, ADR 0054 (décision 13) : la clé servie et vérifiée entre au registre ; la pastille la montre avant tout message', async () => {
    const { userKeys, wrapper } = setup(SERVED)

    const { result } = await renderHook(
      () => {
        useObservedContactKey(ME, BOB, choose)
        return useContactKeys(ME, [BOB])
      },
      { wrapper },
    )

    await expect
      .poll(() => result.current.get(BOB))
      .toEqual({
        status: 'unverified',
        ikPublic: BOB_IK,
      })
    expect(userKeys).toHaveBeenCalledOnce()
  })

  it('KEY-52, échec fermé : une clé que la vérification refuse n’entre pas au registre', async () => {
    const { entries, wrapper } = setup(SERVED)
    const refused: Choose = () => Promise.reject(new Error('certificat refusé'))

    await renderHook(
      () => {
        useObservedContactKey(ME, BOB, refused)
      },
      { wrapper },
    )

    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(entries.size).toBe(0)
  })

  it('KEY-52 : sans directe ouverte, rien n’est lu', async () => {
    const { userKeys, wrapper } = setup(SERVED)

    await renderHook(
      () => {
        useObservedContactKey(ME, undefined, choose)
      },
      { wrapper },
    )

    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(userKeys).not.toHaveBeenCalled()
  })
})
