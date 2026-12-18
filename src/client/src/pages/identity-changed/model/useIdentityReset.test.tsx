import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { type IKeysApi, KeysApiProvider, KeyStoreProvider } from '@/entities/keyring'
import type { KeyStore } from '@/shared/crypto'
import { useIdentityReset } from './useIdentityReset'

const OWNER = { userId: '0193a1b2-0000-7000-8000-000000000001', username: 'camille' }
const OWN = 'AAAAAAAAAAAAAAAAAAAAAA'
const SERVED = 'BBBBBBBBBBBBBBBBBBBBBB'

const fake = vi.hoisted(() => ({
  verified: true,
  revoked: new Map<string, number>(),
  verifiedOwners: [] as unknown[],
}))

vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  ownCertificateSerial: () => Promise.resolve(OWN),
  verifyAccountCertificate: (_store: unknown, _served: unknown, owner: unknown) => {
    fake.verifiedOwners.push(owner)
    return fake.verified ? Promise.resolve() : Promise.reject(new Error('rejeté'))
  },
}))
vi.mock('@/entities/authority', async (original) => ({
  ...(await original<typeof import('@/entities/authority')>()),
  useRevocationReader: () => () =>
    Promise.resolve({ revokedAt: (serial: string) => fake.revoked.get(serial) }),
}))

function wrapper(api: Pick<IKeysApi, 'readOwnKeys'>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <KeysApiProvider api={api as IKeysApi}>
        <KeyStoreProvider api={{} as KeyStore}>{children}</KeyStoreProvider>
      </KeysApiProvider>
    </QueryClientProvider>
  )
}

const served = {
  readOwnKeys: () => Promise.resolve({ certificate: { serial: SERVED } as never, subkeys: [] }),
}

describe('KEY-34, ADR 0061 (décision 11) : useIdentityReset', () => {
  beforeEach(() => {
    fake.verified = true
    fake.revoked = new Map([[OWN, 1_000]])
    fake.verifiedOwners = []
  })

  it('certificat servi vérifié pour le compte et ancien certificat révoqué : attestée', async () => {
    const { result } = await renderHook(() => useIdentityReset(OWNER), { wrapper: wrapper(served) })
    await expect.poll(() => result.current).toBe(true)
    expect(fake.verifiedOwners).toEqual([OWNER])
  })

  it('16.1 : un certificat servi refusé laisse la page bloquée sans effacement', async () => {
    fake.verified = false
    const { result } = await renderHook(() => useIdentityReset(OWNER), { wrapper: wrapper(served) })
    await expect.poll(() => fake.verifiedOwners.length).toBe(1)
    expect(result.current).toBe(false)
  })

  it('16.1 : un ancien certificat absent de la liste vérifiée laisse la page bloquée', async () => {
    fake.revoked = new Map()
    const { result } = await renderHook(() => useIdentityReset(OWNER), { wrapper: wrapper(served) })
    await expect.poll(() => fake.verifiedOwners.length).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toBe(false)
  })

  it('16.1 : aucun certificat servi, non attestée', async () => {
    const { result } = await renderHook(() => useIdentityReset(OWNER), {
      wrapper: wrapper({ readOwnKeys: () => Promise.resolve(undefined) }),
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toBe(false)
    expect(fake.verifiedOwners).toEqual([])
  })
})
