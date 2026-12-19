import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { StoredEnvelope } from '../api/IMessagesApi'
import { useContactRegistry } from '@/entities/contact/@x/message'
import type { ContactEntry } from '@/shared/crypto'
import { BOB, BOB_IK, CONV, ME, openings } from './testing/fakeOpen'
import { item, PERIODS, setup } from './testing/harness'
import { type PreviewSource, useConversationPreviews } from './useConversationPreviews'

// CDC 7.7 : la cryptographie est éprouvée dans shared/crypto ; ici, l'enveloppe factice dit ce que l'ouverture rend.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  openMessage: (await import('./testing/fakeOpen')).fakeOpenMessage,
  verifyTimestampToken: (await import('./testing/fakeOpen')).fakeVerifyTimestampToken,
  verifyCrl: (await import('./testing/fakeOpen')).fakeVerifyCrl,
}))

const OTHER = '0193a1b2-0000-7000-8000-0000000000dd'

function source(id: string, lastEnvelope: StoredEnvelope | null): PreviewSource {
  return { id, lastServerSeq: 10, memberships: PERIODS, lastEnvelope }
}

describe('entities/message : aperçus de la liste (CNV-04, ADR 0048 décision 6, KEY-41)', () => {
  it('CNV-04 : la dernière enveloppe de chaque conversation s’ouvre ; sans message, pas d’aperçu', async () => {
    const { wrapper } = setup([])
    const list = [
      source(CONV, item(3)),
      source(OTHER, item(4, { senderSeq: 4, conversationId: OTHER })),
      source('0193a1b2-0000-7000-8000-0000000000ee', null),
    ]

    const { result } = await renderHook(() => useConversationPreviews(list, ME), { wrapper })

    await expect
      .poll(() => [...result.current].map(([id, view]) => [id, view.status, view.body]))
      .toEqual([
        [CONV, 'verified', 'texte secret 3'],
        [OTHER, 'verified', 'texte secret 4'],
      ])
  })

  it('7.7 étape 5 : une enveloppe signée pour une autre conversation est refusée, sans texte', async () => {
    const { wrapper } = setup([])
    const list = [source(OTHER, item(4))]

    const { result } = await renderHook(() => useConversationPreviews(list, ME), { wrapper })

    await expect.poll(() => result.current.get(OTHER)?.status).toBe('integrity_failed')
    expect(result.current.get(OTHER)?.body).toBeNull()
  })

  it('CNV-04 : une liste relue n’ouvre pas deux fois la même enveloppe', async () => {
    const { wrapper } = setup([])
    const { result, rerender } = await renderHook(
      (props?: { list: PreviewSource[] }) => useConversationPreviews(props?.list ?? [], ME),
      { wrapper, initialProps: { list: [source(CONV, item(3))] } },
    )
    await expect.poll(() => result.current.get(CONV)?.status).toBe('verified')
    const before = openings.count

    await rerender({ list: [source(CONV, item(3))] })
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(openings.count).toBe(before)
  })

  it('ADR 0061 (décision 1), A10 : un certificat qui échoue sans cesse n’est pas redemandé en rafale', async () => {
    const { wrapper, serials } = setup([], { failingSerial: 'CASSECASSECASSECASSE00' })
    const broken = {
      ...item(3),
      envelope: { ...item(3).envelope, senderCertSerial: 'CASSECASSECASSECASSE00' },
    }
    const list = [source(CONV, broken)]

    const { result } = await renderHook(() => useConversationPreviews(list, ME), { wrapper })
    await expect.poll(() => serials.length).toBeGreaterThan(0)
    await new Promise((resolve) => setTimeout(resolve, 1_500))

    expect(result.current.get(CONV)?.status ?? 'pending').toBe('pending')
    expect(serials.length).toBeLessThanOrEqual(2)
  })

  it('AUTH-52 : une liste passive n’ouvre pas une enveloppe au certificat inconnu ; la prochaine action l’ouvre', async () => {
    const { wrapper, serials, clock } = setup([])
    const { result, rerender } = await renderHook(
      (props?: { list: PreviewSource[] }) => useConversationPreviews(props?.list ?? [], ME),
      { wrapper, initialProps: { list: [source(CONV, item(3))] } },
    )
    await expect.poll(() => result.current.get(CONV)?.status).toBe('verified')
    clock.at += 61_000
    const fresh = 'NOUVEAUNOUVEAUNOUVEAU0'

    await rerender({
      list: [
        source(CONV, { ...item(4), envelope: { ...item(4).envelope, senderCertSerial: fresh } }),
      ],
    })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.get(CONV)).toMatchObject({ status: 'pending', body: null })
    expect(serials).not.toContain(fresh)
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => result.current.get(CONV)?.status).toBe('verified')
  })

  it('KEY-51, ADR 0048 décision 11 : après l’acceptation de la clé, l’aperçu passe de « Clé modifiée » à vérifié', async () => {
    const known: ContactEntry = {
      ownerId: ME,
      userId: BOB,
      certSerial: new Uint8Array(16).fill(1),
      ikPublic: new Uint8Array(32).fill(2),
      notBefore: 0,
      firstSeenAt: 0,
      verifiedAt: null,
      pending: null,
      formerIkPublics: [],
    }
    const { wrapper } = setup([], { contacts: new Map([[BOB, known]]) })
    const list = [source(CONV, item(3))]
    const { result } = await renderHook(
      () => ({ previews: useConversationPreviews(list, ME), registry: useContactRegistry(ME) }),
      { wrapper },
    )
    await expect.poll(() => result.current.previews.get(CONV)?.status).toBe('key_changed')

    await result.current.registry.accept(BOB, BOB_IK)

    await expect.poll(() => result.current.previews.get(CONV)?.status).toBe('verified')
  })
})
