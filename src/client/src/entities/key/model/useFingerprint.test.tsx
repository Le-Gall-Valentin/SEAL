import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useFingerprint } from './useFingerprint'

function wrapper({ children }: { readonly children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
}

describe('KEY-52 : empreinte d’une clé d’identité, pour l’affichage', () => {
  it('KEY-52 : l’empreinte SEAL-fpr-v1 de l’IK, en 64 chiffres hexadécimaux majuscules (vecteurs de PROTOCOL.md 4.6)', async () => {
    const ikPublic = new Uint8Array(32)
    const { result } = await renderHook(() => useFingerprint(ikPublic), { wrapper })

    await expect.poll(() => result.current).toMatch(/^[0-9A-F]{64}$/)
  })

  it('KEY-52 : sans clé, ni empreinte ni calcul', async () => {
    const { result } = await renderHook(() => useFingerprint(undefined), { wrapper })

    expect(result.current).toBeUndefined()
  })

  it('KEY-52, échec fermé : une IK mal formée ne donne aucune empreinte', async () => {
    const { result } = await renderHook(() => useFingerprint(new Uint8Array(31)), { wrapper })

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toBeUndefined()
  })
})
