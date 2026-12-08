import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { IKeysApi, StoredVaultView } from '../api/IKeysApi'
import { KeysApiProvider } from './keysApiPort'
import { useRecoveryKeyCreatedAt } from './useRecoveryKeyCreatedAt'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'

function wrapperWith(readVault: IKeysApi['readVault']) {
  const never = () => Promise.reject(new Error('non attendu'))
  const api: IKeysApi = {
    createChallenge: never,
    publishIdentity: never,
    resetIdentity: never,
    publishSubkey: never,
    readVault,
    saveVault: never,
    regenerateRecoveryKey: never,
    readOwnKeys: never,
  }
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <KeysApiProvider api={api}>{children}</KeysApiProvider>
    </QueryClientProvider>
  )
}

const vault = (recoveryKeyCreatedAt: number): StoredVaultView => ({
  vaultVersion: 3,
  salt: 'A'.repeat(22),
  nonceK: 'A'.repeat(16),
  wrappedVdk: 'A'.repeat(64),
  nonceB: 'A'.repeat(16),
  blob: 'A'.repeat(64),
  recoveryKeyCreatedAt,
})

describe('KEY-35, ADR 0054 (décision 3) : date de la clé de récupération', () => {
  it('KEY-35 : la date rendue par GET /keys/vault, relue sur demande après une régénération', async () => {
    let served = 1_764_300_000_000
    const { result } = await renderHook(() => useRecoveryKeyCreatedAt(ME), {
      wrapper: wrapperWith(() => Promise.resolve(vault(served))),
    })
    await expect.poll(() => result.current.createdAt).toBe(1_764_300_000_000)

    served = 1_765_000_000_000
    result.current.refresh()

    await expect.poll(() => result.current.createdAt).toBe(1_765_000_000_000)
  })

  it('KEY-35 : sans coffre, ou en échec de lecture, aucune date', async () => {
    const none = await renderHook(() => useRecoveryKeyCreatedAt(ME), {
      wrapper: wrapperWith(() => Promise.resolve(undefined)),
    })
    const failed = await renderHook(() => useRecoveryKeyCreatedAt(ME), {
      wrapper: wrapperWith(() => Promise.reject(new Error('réseau'))),
    })

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(none.result.current.createdAt).toBeUndefined()
    expect(failed.result.current.createdAt).toBeUndefined()
  })
})
