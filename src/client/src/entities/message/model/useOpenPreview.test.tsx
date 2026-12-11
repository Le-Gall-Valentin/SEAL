import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { CONV, ME } from './testing/fakeOpen'
import { item, PERIODS, setup } from './testing/harness'
import { useOpenPreview } from './useOpenPreview'

// CDC 7.7 : la cryptographie est éprouvée dans shared/crypto ; ici, l'enveloppe factice dit ce que l'ouverture rend.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  openMessage: (await import('./testing/fakeOpen')).fakeOpenMessage,
  verifyTimestampToken: (await import('./testing/fakeOpen')).fakeVerifyTimestampToken,
  verifyCrl: (await import('./testing/fakeOpen')).fakeVerifyCrl,
}))

const OTHER = '0193a1b2-0000-7000-8000-0000000000dd'

describe('entities/message : ouverture d’un aperçu isolé (ACC-05, CNV-04, 7.7)', () => {
  it('ACC-05 : la dernière enveloppe s’ouvre aux règles de la liste ; vérifiée, son texte', async () => {
    const { wrapper } = setup([])
    const { result } = await renderHook(() => useOpenPreview(ME), { wrapper })

    const view = await result.current({
      id: CONV,
      lastServerSeq: 10,
      memberships: PERIODS,
      lastEnvelope: item(3),
    })

    expect(view).toMatchObject({ status: 'verified', body: 'texte secret 3' })
  })

  it('ACC-05, 7.7 étape 5, échec fermé : une enveloppe d’une autre conversation est refusée, sans texte', async () => {
    const { wrapper } = setup([])
    const { result } = await renderHook(() => useOpenPreview(ME), { wrapper })

    const view = await result.current({
      id: OTHER,
      lastServerSeq: 10,
      memberships: PERIODS,
      lastEnvelope: item(4),
    })

    expect(view).toMatchObject({ status: 'integrity_failed', body: null })
  })

  it('ACC-05 : sans dernière enveloppe, rien', async () => {
    const { wrapper } = setup([])
    const { result } = await renderHook(() => useOpenPreview(ME), { wrapper })

    await expect(
      result.current({ id: CONV, lastServerSeq: 0, memberships: PERIODS, lastEnvelope: null }),
    ).resolves.toBeNull()
  })
})
