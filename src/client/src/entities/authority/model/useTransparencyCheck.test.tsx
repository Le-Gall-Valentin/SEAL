import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring/@x/authority'
import { ApiError } from '@/shared/lib'
import type { KeyStore, TransparencyCheck, TransparencySource } from '@/shared/crypto'
import type { IAuthorityApi } from '../api/IAuthorityApi'
import { AuthorityApiProvider } from './authorityApiPort'
import { useTransparencyCheck } from './useTransparencyCheck'

// KEY-15 : le contrôle lui-même est testé dans shared/crypto sur une vraie base ; ici, son branchement.
const crypto = vi.hoisted(() => ({
  verdicts: [] as (TransparencyCheck | Error)[],
  calls: [] as { store: unknown; ownerId: string; source: TransparencySource }[],
}))

vi.mock('@/shared/crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/crypto')>()),
  checkTransparency: (store: unknown, ownerId: string, source: TransparencySource) => {
    crypto.calls.push({ store, ownerId, source })
    const next = crypto.verdicts.shift() ?? 'logged'
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  },
}))

const OWNER = '0192f7a1-ffff-7000-8000-00000000a11c'
const never = () => Promise.reject(new Error('non attendu'))
const store = { close: () => undefined } as unknown as KeyStore

function setUp(api: Partial<IAuthorityApi> = {}) {
  crypto.calls.length = 0
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const authority: IAuthorityApi = {
    fetchAuthority: never,
    fetchRevocationList: never,
    fetchTreeHead: never,
    fetchInclusion: never,
    fetchConsistency: never,
    ...api,
  }
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuthorityApiProvider api={authority}>
        <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
      </AuthorityApiProvider>
    </QueryClientProvider>
  )
  return { client, wrapper }
}

describe('KEY-15, ADR 0059 : contrôle du journal de transparence pour le compte connecté', () => {
  it('KEY-15 : le contrôle porte sur le trousseau de l’appareil et sur le compte connecté', async () => {
    crypto.verdicts = ['logged']
    const { wrapper } = setUp()

    const { result } = await renderHook(() => useTransparencyCheck(OWNER), { wrapper })

    await expect.poll(() => result.current.data).toBe('logged')
    expect(crypto.calls).toHaveLength(1)
    expect(crypto.calls[0]?.store).toBe(store)
    expect(crypto.calls[0]?.ownerId).toBe(OWNER)
  })

  it('KEY-15 : la source lit les trois routes de l’API, avec le signal d’annulation', async () => {
    crypto.verdicts = ['logged']
    const fetchTreeHead = vi.fn(never)
    const fetchInclusion = vi.fn(never)
    const fetchConsistency = vi.fn(never)
    const { wrapper } = setUp({ fetchTreeHead, fetchInclusion, fetchConsistency })
    await renderHook(() => useTransparencyCheck(OWNER), { wrapper })
    await expect.poll(() => crypto.calls.length).toBe(1)
    const source = crypto.calls[0]?.source

    await Promise.allSettled([
      source?.head(),
      source?.inclusion('AAA', 3),
      source?.consistency(2, 3),
    ])

    expect(fetchTreeHead).toHaveBeenCalledWith(expect.any(AbortSignal))
    expect(fetchInclusion).toHaveBeenCalledWith('AAA', 3, expect.any(AbortSignal))
    expect(fetchConsistency).toHaveBeenCalledWith(2, 3, expect.any(AbortSignal))
  })

  it('KEY-15 : un blocage reste pour la page, même si une relecture le dément', async () => {
    crypto.verdicts = ['unlogged', 'logged']
    const { wrapper } = setUp()
    const { result } = await renderHook(() => useTransparencyCheck(OWNER), { wrapper })
    await expect.poll(() => result.current.data).toBe('unlogged')

    await result.current.refetch()

    expect(result.current.data).toBe('unlogged')
  })

  it('A10 : une panne laisse le contrôle en erreur, sans verdict', async () => {
    crypto.verdicts = [new TypeError('Failed to fetch')]
    const { wrapper } = setUp()

    const { result } = await renderHook(() => useTransparencyCheck(OWNER), { wrapper })

    await expect.poll(() => result.current.isError).toBe(true)
    expect(result.current.data).toBeUndefined()
  })
  it('KEY-15, ADR 0059 (décision 10) : un refus du serveur pendant le contrôle bloque', async () => {
    crypto.verdicts = [new ApiError(400, 'VALIDATION_FAILED')]
    const { wrapper } = setUp()

    const { result } = await renderHook(() => useTransparencyCheck(OWNER), { wrapper })

    await expect.poll(() => result.current.data).toBe('unlogged')
  })
})
