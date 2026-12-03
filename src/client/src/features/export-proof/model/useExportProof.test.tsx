import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { MessageView } from '@/entities/message'
import { useExportProof } from './useExportProof'

const calls = vi.hoisted(() => ({
  built: [] as unknown[],
  downloads: [] as [string, string][],
  keyring: { userId: 'me' },
  missing: false,
}))

vi.mock('@/entities/message', async (original) => ({
  ...(await original<typeof import('@/entities/message')>()),
  useProofSource: () => (view: MessageView) => Promise.resolve({ source: view.messageId }),
}))
vi.mock('@/entities/keyring', async (original) => ({
  ...(await original<typeof import('@/entities/keyring')>()),
  useKeyStore: () => ({
    loadKeyring: () => Promise.resolve(calls.missing ? undefined : calls.keyring),
  }),
}))
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  buildProof: (_store: unknown, keyring: unknown, source: unknown) => {
    calls.built.push([keyring, source])
    return Promise.resolve('{"format":"seal-proof-v1"}\n')
  },
}))
vi.mock('@/shared/lib', async (original) => ({
  ...(await original<typeof import('@/shared/lib')>()),
  downloadText: (name: string, text: string) => {
    calls.downloads.push([name, text])
  },
}))

const VIEW = { messageId: '0193a1b2-0000-7000-8000-000000000001' } as MessageView

describe('features/export-proof : construction et téléchargement (NR-06, ADR 0049 décision 14)', () => {
  it('NR-06 : la preuve se construit par le trousseau et se télécharge sous seal-preuve-{messageId}.json', async () => {
    const { result } = await renderHook(() => useExportProof('c', 'me'))

    await result.current(VIEW)

    expect(calls.built).toEqual([[calls.keyring, { source: VIEW.messageId }]])
    expect(calls.downloads).toEqual([
      [`seal-preuve-${VIEW.messageId}.json`, '{"format":"seal-proof-v1"}\n'],
    ])
  })

  it('NR-06 : sans trousseau sur l’appareil, aucune preuve ni fichier (échec fermé)', async () => {
    calls.downloads.length = 0
    calls.missing = true
    const { result } = await renderHook(() => useExportProof('c', 'me'))

    await expect(result.current(VIEW)).rejects.toThrow()
    expect(calls.downloads).toEqual([])
  })
})
