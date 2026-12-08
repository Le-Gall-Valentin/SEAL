import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useContactKeys } from '@/entities/contact'
import { KeyStoreProvider, useKeyStore } from '@/entities/keyring'
import { type IMessagesApi, MessagesApiProvider, userKeysKey } from '@/entities/message'
import { useObservedContactKey } from './useObservedContactKey'

type FakeStore = ReturnType<typeof useKeyStore>
type Entry = NonNullable<Awaited<ReturnType<FakeStore['loadContact']>>>
type Choose = NonNullable<Parameters<typeof useObservedContactKey>[2]>

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const BOB_IK = new Uint8Array(32).fill(4)
const BOB_FORMER_IK = new Uint8Array(32).fill(3)
const SERVED = { certificate: {}, subkeys: [] } as unknown as Awaited<
  ReturnType<IMessagesApi['userKeys']>
>
/** Les clés de Bob d'avant sa réinitialisation, restées dans le cache de la session. */
const SERVED_BEFORE_RESET = { certificate: {}, subkeys: [] } as unknown as typeof SERVED

/** Bob au registre de ME : `ikPublic` acceptée et vérifiée, rien en attente. */
function known(ikPublic: Uint8Array, formerIkPublics: readonly Uint8Array[] = []): Entry {
  return {
    ownerId: ME,
    userId: BOB,
    certSerial: new Uint8Array(16).fill(2),
    ikPublic,
    notBefore: 0,
    firstSeenAt: 0,
    verifiedAt: 1,
    pending: null,
    formerIkPublics,
  }
}

function setup(served: typeof SERVED | undefined, client: QueryClient = new QueryClient()) {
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
    <QueryClientProvider client={client}>
      <KeyStoreProvider api={store}>
        <MessagesApiProvider api={messages}>{children}</MessagesApiProvider>
      </KeyStoreProvider>
    </QueryClientProvider>
  )
  return { entries, userKeys, wrapper }
}

const choose: Choose = (_store, served, recipientId) =>
  Promise.resolve({
    recipientId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: served === SERVED_BEFORE_RESET ? BOB_FORMER_IK : BOB_IK,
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

  it('KEY-52, ADR 0054 (décision 20) : un contact connu réinitialisé depuis passe en « Clé modifiée » dès l’ouverture', async () => {
    const { entries, wrapper } = setup(SERVED)
    entries.set(BOB, known(BOB_FORMER_IK))

    const { result } = await renderHook(
      () => {
        useObservedContactKey(ME, BOB, choose)
        return useContactKeys(ME, [BOB])
      },
      { wrapper },
    )

    await expect
      .poll(() => result.current.get(BOB))
      .toEqual({ status: 'changed', ikPublic: BOB_IK })
  })

  it('KEY-52, ADR 0054 (décision 20) : une clé d’avant la réinitialisation restée en cache est relue au serveur, sans fausse « Clé modifiée »', async () => {
    const client = new QueryClient()
    client.setQueryData(userKeysKey(BOB), SERVED_BEFORE_RESET)
    const { entries, userKeys, wrapper } = setup(SERVED, client)
    // La nouvelle clé de Bob a déjà été acceptée, et vérifiée ; l'ancienne reste connue (KEY-34).
    entries.set(BOB, known(BOB_IK, [BOB_FORMER_IK]))

    const { result } = await renderHook(
      () => {
        useObservedContactKey(ME, BOB, choose)
        return useContactKeys(ME, [BOB])
      },
      { wrapper },
    )

    await expect.poll(() => userKeys.mock.calls.length).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(entries.get(BOB)?.pending).toBeNull()
    expect(result.current.get(BOB)).toEqual({ status: 'verified', ikPublic: BOB_IK })
  })
})
