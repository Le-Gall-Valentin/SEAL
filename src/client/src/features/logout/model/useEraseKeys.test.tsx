import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring'
import {
  eraseKeyStore,
  generateKeyring,
  generateRecoveryKey,
  type KeyStore,
  KeyStoreBlockedError,
  openKeyStore,
} from '@/shared/crypto'
import { NetworkError } from '@/shared/lib'
import type { ILogoutApi } from '../api/ILogoutApi'
import { LogoutApiProvider } from './logoutApiPort'
import { useEraseKeys } from './useEraseKeys'
import { useLogout } from './useLogout'

// La vraie suppression, observée : ses refus (onglet qui ne cède pas) sont testés dans shared/crypto.
vi.mock('@/shared/crypto', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/shared/crypto')>()
  return { ...original, eraseKeyStore: vi.fn(original.eraseKeyStore) }
})

const USER_ID = '0192f7a1-ffff-7000-8000-00000000a11c'
let opened = 0

async function deviceWithKeys(): Promise<{ store: KeyStore; name: string }> {
  opened += 1
  const name = `seal-erase-test-${String(Date.now())}-${String(opened)}`
  const store = await openKeyStore(name)
  const { keyring } = await generateKeyring(USER_ID, generateRecoveryKey(), Date.now())
  await store.saveKeyring(keyring)
  return { store, name }
}

/** Le trousseau rouvert sous le même nom : vide si la base a été supprimée. */
async function keyringAfter(name: string): Promise<unknown> {
  const reopened = await openKeyStore(name)
  try {
    return await reopened.loadKeyring(USER_ID)
  } finally {
    reopened.close()
  }
}

function wrapperFor(store: KeyStore, api: ILogoutApi, client: QueryClient) {
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <LogoutApiProvider api={api}>
        <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
      </LogoutApiProvider>
    </QueryClientProvider>
  )
}

async function renderErase(store: KeyStore, api: ILogoutApi, reload: () => void) {
  const client = new QueryClient()
  client.setQueryData(['conversations'], ['secret'])
  const wrapper = wrapperFor(store, api, client)
  return { client, ...(await renderHook(() => useEraseKeys(reload), { wrapper })) }
}

afterEach(() => {
  vi.mocked(eraseKeyStore).mockClear()
})

describe('KEY-42, ADR 0054 (décision 1) : se déconnecter et effacer les clés de cet appareil', () => {
  it('KEY-42 : la base de l’appareil est supprimée, puis la session se ferme, le client oublie tout et recharge', async () => {
    const { store, name } = await deviceWithKeys()
    const order: string[] = []
    vi.mocked(eraseKeyStore).mockImplementationOnce(async (target) => {
      const { eraseKeyStore: erase } =
        await vi.importActual<typeof import('@/shared/crypto')>('@/shared/crypto')
      await erase(target)
      order.push('erase')
    })
    const logout = vi.fn(() => {
      order.push('logout')
      return Promise.resolve()
    })
    const reload = vi.fn(() => {
      order.push('reload')
    })
    const { client, result } = await renderErase(store, { logout }, reload)

    result.current.erase()

    await expect.poll(() => reload.mock.calls.length).toBe(1)
    expect(order).toEqual(['erase', 'logout', 'reload'])
    expect(vi.mocked(eraseKeyStore)).toHaveBeenCalledWith(store)
    expect(client.getQueryData(['conversations'])).toBeUndefined()
    expect(await keyringAfter(name)).toBeUndefined()
  })

  it('KEY-42, A10 : une suppression qui échoue laisse la session ouverte et le dit', async () => {
    const { store, name } = await deviceWithKeys()
    vi.mocked(eraseKeyStore).mockRejectedValueOnce(new KeyStoreBlockedError('retenue'))
    const logout = vi.fn(() => Promise.resolve())
    const reload = vi.fn()
    const { result } = await renderErase(store, { logout }, reload)

    result.current.erase()

    await expect.poll(() => result.current.failure).toEqual({ kind: 'erase' })
    expect(logout).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
    store.close()
    expect(await keyringAfter(name)).toBeDefined()
  })

  it('KEY-42 : clés effacées mais déconnexion ratée, l’erreur réseau s’affiche et « Réessayer » termine', async () => {
    const { store, name } = await deviceWithKeys()
    const logout = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce()
    const reload = vi.fn()
    const { result } = await renderErase(store, { logout }, reload)

    result.current.erase()
    await expect.poll(() => result.current.failure).toEqual({ kind: 'network' })
    expect(reload).not.toHaveBeenCalled()

    result.current.erase()

    await expect.poll(() => reload.mock.calls.length).toBe(1)
    expect(logout).toHaveBeenCalledTimes(2)
    expect(await keyringAfter(name)).toBeUndefined()
  })

  it('KEY-42 : « Annuler » efface l’échec affiché', async () => {
    const { store } = await deviceWithKeys()
    vi.mocked(eraseKeyStore).mockRejectedValueOnce(new KeyStoreBlockedError('retenue'))
    const { result } = await renderErase(store, { logout: () => Promise.resolve() }, vi.fn())
    result.current.erase()
    await expect.poll(() => result.current.failure).toEqual({ kind: 'erase' })

    result.current.reset()

    await expect.poll(() => result.current.failure).toBeNull()
    store.close()
  })

  it('KEY-42 : « Se déconnecter » seul garde les clés de l’appareil', async () => {
    const { store, name } = await deviceWithKeys()
    const logout = vi.fn(() => Promise.resolve())
    const wrapper = wrapperFor(store, { logout }, new QueryClient())
    const { result } = await renderHook(() => useLogout(), { wrapper })

    result.current.mutate()

    await expect.poll(() => logout.mock.calls.length).toBe(1)
    expect(vi.mocked(eraseKeyStore)).not.toHaveBeenCalled()
    store.close()
    expect(await keyringAfter(name)).toBeDefined()
  })
})
