import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { KeyStore, StoredCertificate } from '@/shared/crypto'
import { KeyStoreProvider } from './keyStorePort'
import { useOwnIdentity } from './useOwnIdentity'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const IK = new Uint8Array(32).fill(4)
const CERTIFICATE: StoredCertificate = {
  serial: new Uint8Array(16).fill(1),
  issuerKeyId: new Uint8Array(8).fill(2),
  subjectId: ME,
  username: 'valentin.dupont',
  ikPublic: IK,
  notBefore: 1_764_300_000_000,
  notAfter: 1_798_600_000_000,
  usage: 3,
  signature: new Uint8Array(64).fill(3),
}

function wrapperWith(certificate: StoredCertificate | undefined) {
  const never = () => Promise.reject(new Error('non attendu'))
  const store: KeyStore = {
    loadKeyring: never,
    saveKeyring: never,
    loadCertificate: (userId) => Promise.resolve(userId === ME ? certificate : undefined),
    loadAuthority: never,
    loadContact: never,
    updateContact: never,
    loadGroupHead: never,
    advanceGroupHead: never,
    close: () => undefined,
  }
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
    </QueryClientProvider>
  )
}

describe('KEY-52 : la clé d’identité de ce compte, pour « Votre clé » et « Mes clés »', () => {
  it('KEY-52 : l’IK, l’identifiant et la date du certificat enregistré sur l’appareil', async () => {
    const { result } = await renderHook(() => useOwnIdentity(ME), {
      wrapper: wrapperWith(CERTIFICATE),
    })

    await expect
      .poll(() => result.current)
      .toEqual({ ikPublic: IK, username: 'valentin.dupont', createdAt: 1_764_300_000_000 })
  })

  it('KEY-52 : sans certificat enregistré, rien', async () => {
    const { result } = await renderHook(() => useOwnIdentity(ME), {
      wrapper: wrapperWith(undefined),
    })

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toBeUndefined()
  })
})
