import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring/@x/authority'
import type { KeyStore } from '@/shared/crypto'
import { usePinnedAuthorityFingerprint } from './usePinnedAuthorityFingerprint'

// Vecteur de PROTOCOL.md 4.1 (vectors/identity.json, section authority).
const CA_KEY = Uint8Array.from(atob('11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo'), (char) =>
  char.charCodeAt(0),
)
const CA_FINGERPRINT = '21FE31DFA154A261626BF854046FD2271B7BED4B6ABE45AA58877EF47F9721B9'

function wrapperWith(pinned: Uint8Array<ArrayBuffer> | undefined) {
  const never = () => Promise.reject(new Error('non attendu'))
  const store: KeyStore = {
    loadKeyring: never,
    saveKeyring: never,
    loadCertificate: never,
    loadAuthority: () => Promise.resolve(pinned),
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

describe('KEY-10, ADR 0054 (décision 4) : empreinte de l’Autorité épinglée sur l’appareil', () => {
  it('KEY-10 : l’empreinte SHA-256 de la clé épinglée', async () => {
    const { result } = await renderHook(() => usePinnedAuthorityFingerprint(), {
      wrapper: wrapperWith(CA_KEY),
    })

    await expect.poll(() => result.current).toBe(CA_FINGERPRINT)
  })

  it('KEY-10, échec fermé : sans Autorité épinglée, aucune empreinte', async () => {
    const { result } = await renderHook(() => usePinnedAuthorityFingerprint(), {
      wrapper: wrapperWith(undefined),
    })

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toBeUndefined()
  })
})
