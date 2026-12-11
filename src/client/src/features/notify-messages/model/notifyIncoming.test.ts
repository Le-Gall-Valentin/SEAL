import { describe, expect, it, vi } from 'vitest'
import type { NotificationPreferences } from '@/entities/preferences'
import { type NotifierDeps, notifyIncoming } from './notifyIncoming'

const CONVERSATION = '0193a1b2-0000-7000-8000-0000000000c1'

function deps(overrides: Partial<NotifierDeps> = {}) {
  return {
    visible: () => false,
    permission: () => 'granted' as const,
    show: vi.fn<NotifierDeps['show']>(),
    chime: vi.fn<NotifierDeps['chime']>(),
    previewText: vi.fn<NotifierDeps['previewText']>(() => Promise.resolve('Salut !')),
    newMessage: 'Nouveau message',
    isLocked: () => false,
    ...overrides,
  }
}

const ALL: NotificationPreferences = { desktop: true, sound: true, preview: false }

describe('features/notify-messages : notification d’un message reçu (ACC-05, ADR 0056)', () => {
  it('ACC-05 : onglet caché, aperçu masqué : « SEAL », « Nouveau message », sans ouvrir le message', async () => {
    const d = deps()

    await notifyIncoming(d, ALL, CONVERSATION)

    expect(d.show).toHaveBeenCalledExactlyOnceWith('SEAL', {
      body: 'Nouveau message',
      tag: CONVERSATION,
      icon: '/favicon.svg',
    })
    expect(d.previewText).not.toHaveBeenCalled()
    expect(d.chime).toHaveBeenCalledTimes(1)
  })

  it('ACC-05 : aperçu affiché, le texte vérifié devient le corps', async () => {
    const d = deps()

    await notifyIncoming(d, { ...ALL, preview: true }, CONVERSATION)

    expect(d.previewText).toHaveBeenCalledExactlyOnceWith(CONVERSATION)
    expect(d.show).toHaveBeenCalledWith('SEAL', expect.objectContaining({ body: 'Salut !' }))
  })

  it('ACC-05, 7.7, échec fermé : un message non vérifié ne montre que « Nouveau message »', async () => {
    const d = deps({ previewText: () => Promise.resolve(null) })

    await notifyIncoming(d, { ...ALL, preview: true }, CONVERSATION)

    expect(d.show).toHaveBeenCalledWith(
      'SEAL',
      expect.objectContaining({ body: 'Nouveau message' }),
    )
  })

  it('ACC-05, A10 : une ouverture en échec ne montre que « Nouveau message »', async () => {
    const d = deps({ previewText: () => Promise.reject(new Error('trousseau')) })

    await notifyIncoming(d, { ...ALL, preview: true }, CONVERSATION)

    expect(d.show).toHaveBeenCalledWith(
      'SEAL',
      expect.objectContaining({ body: 'Nouveau message' }),
    )
  })

  it('ACC-05 : onglet visible, ni notification ni son', async () => {
    const d = deps({ visible: () => true })

    await notifyIncoming(d, ALL, CONVERSATION)

    expect(d.show).not.toHaveBeenCalled()
    expect(d.chime).not.toHaveBeenCalled()
  })

  it.each([
    ['préférence coupée', { ...ALL, desktop: false }, 'granted'],
    ['permission refusée', ALL, 'denied'],
    ['navigateur sans API', ALL, 'unsupported'],
  ] as const)(
    'ACC-05 : %s, pas de notification ; le son reste',
    async (_, preferences, permission) => {
      const d = deps({ permission: () => permission })

      await notifyIncoming(d, preferences, CONVERSATION)

      expect(d.show).not.toHaveBeenCalled()
      expect(d.chime).toHaveBeenCalledTimes(1)
    },
  )

  it('ACC-05 : « Son » coupé, aucun signal', async () => {
    const d = deps()

    await notifyIncoming(d, { ...ALL, sound: false }, CONVERSATION)

    expect(d.chime).not.toHaveBeenCalled()
    expect(d.show).toHaveBeenCalledTimes(1)
  })

  it('ACC-05, ADR 0056 (décision 4) : SEAL verrouillé, l’aperçu affiché ne montre que « Nouveau message »', async () => {
    const d = deps({ isLocked: () => true })

    await notifyIncoming(d, { ...ALL, preview: true }, CONVERSATION)

    expect(d.previewText).not.toHaveBeenCalled()
    expect(d.show).toHaveBeenCalledWith(
      'SEAL',
      expect.objectContaining({ body: 'Nouveau message' }),
    )
  })

  it('ACC-05, ADR 0056 (décision 4) : un verrou posé pendant l’ouverture de l’aperçu ne laisse sortir aucun texte', async () => {
    let locked = false
    const d = deps({
      isLocked: () => locked,
      previewText: vi.fn<NotifierDeps['previewText']>(() => {
        locked = true
        return Promise.resolve('texte secret')
      }),
    })

    await notifyIncoming(d, { ...ALL, preview: true }, CONVERSATION)

    expect(d.show).toHaveBeenCalledWith(
      'SEAL',
      expect.objectContaining({ body: 'Nouveau message' }),
    )
  })
})
