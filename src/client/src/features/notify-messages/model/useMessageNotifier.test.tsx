import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { MessageView, StoredEnvelope } from '@/entities/message'
import { CurrentPreferencesProvider, DEFAULT_PREFERENCES } from '@/entities/preferences'
import { useMessageNotifier } from './useMessageNotifier'

const CONVERSATION = '0193a1b2-0000-7000-8000-0000000000c1'
const CACHED: StoredEnvelope = { serverSeq: 3, serverReceivedAt: 1, envelope: { v: 'ancienne' } }
const ARRIVED: StoredEnvelope = { serverSeq: 4, serverReceivedAt: 2, envelope: { v: 'reçue' } }

const opener = vi.hoisted(() => ({
  open: vi.fn<(source: { readonly lastEnvelope: unknown }) => Promise<unknown>>(),
}))

vi.mock('@/entities/message', async (original) => ({
  ...(await original<typeof import('@/entities/message')>()),
  useOpenPreview: () => opener.open,
}))

vi.mock('@/entities/conversation', async (original) => ({
  ...(await original<typeof import('@/entities/conversation')>()),
  cachedConversation: () => ({ id: CONVERSATION, lastEnvelope: CACHED }),
}))

const shown = vi.fn<(title: string, options: NotificationOptions) => void>()

/** Le constructeur Notification du navigateur, permission accordée. */
function FakeNotification(title: string, options: NotificationOptions) {
  shown(title, options)
}

function view(status: 'verified' | 'integrity_failed'): Partial<MessageView> {
  return status === 'verified' ? { status, body: 'Salut !' } : { status }
}

async function notifier(locked: () => boolean) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <CurrentPreferencesProvider
        value={{
          ...DEFAULT_PREFERENCES,
          notifications: { desktop: true, sound: false, preview: true },
        }}
      >
        {children}
      </CurrentPreferencesProvider>
    </QueryClientProvider>
  )
  const { result } = await renderHook(() => useMessageNotifier('moi', locked), { wrapper })
  return result.current
}

describe('features/notify-messages : notificateur branché aux préférences (ACC-05, ADR 0056)', () => {
  beforeEach(() => {
    vi.stubGlobal('Notification', Object.assign(FakeNotification, { permission: 'granted' }))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    shown.mockReset()
    opener.open.mockReset()
  })

  it('ACC-05 : l’aperçu ouvre l’enveloppe de la trame reçue, pas la dernière du cache, et montre son texte vérifié', async () => {
    opener.open.mockResolvedValue(view('verified'))
    const notify = await notifier(() => false)

    notify(CONVERSATION, ARRIVED)

    await expect.poll(() => shown.mock.calls.length).toBe(1)
    expect(opener.open).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: CONVERSATION, lastEnvelope: ARRIVED }),
    )
    expect(shown).toHaveBeenCalledWith('SEAL', expect.objectContaining({ body: 'Salut !' }))
  })

  it('7.7, échec fermé : un message dont l’intégrité échoue ne montre que « Nouveau message »', async () => {
    opener.open.mockResolvedValue(view('integrity_failed'))
    const notify = await notifier(() => false)

    notify(CONVERSATION, ARRIVED)

    await expect.poll(() => shown.mock.calls.length).toBe(1)
    expect(shown).toHaveBeenCalledWith('SEAL', expect.objectContaining({ body: 'Nouveau message' }))
  })

  it('ACC-05, ADR 0056 (décision 4) : SEAL verrouillé, rien n’est ouvert ni montré, sauf « Nouveau message »', async () => {
    const notify = await notifier(() => true)

    notify(CONVERSATION, ARRIVED)

    await expect.poll(() => shown.mock.calls.length).toBe(1)
    expect(opener.open).not.toHaveBeenCalled()
    expect(shown).toHaveBeenCalledWith('SEAL', expect.objectContaining({ body: 'Nouveau message' }))
  })
})
