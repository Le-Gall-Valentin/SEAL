import { type ReactNode, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook } from 'vitest-browser-react'
import type { RealtimeStatus } from '@/entities/session'
import type { SendResult } from './sendMessage'
import { OfflineQueueProvider, useOfflineQueue } from './offlineQueueStore'
import { FLUSH_DELAYS, type FlushDelays, useQueueFlush } from './useQueueFlush'

/** ADR 0056 (décision 25) : des délais courts, injectés, pour éprouver la reprise sans attendre 5 s. */
const FAST: FlushDelays = { networkRetryMs: 60, secondMs: 20 }

const A = '0193a1b2-0000-7000-8000-0000000000aa'
const OK: SendResult = {
  ok: true,
  senderSeq: 1,
  messageId: '0193a1b2-0000-7000-8000-000000000001',
  serverSeq: 1,
  serverReceivedAt: 0,
}

async function mount(
  send: (body: string) => Promise<SendResult>,
  ready = true,
  start: RealtimeStatus = 'cut',
) {
  const connection = { current: start }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <OfflineQueueProvider connection={connection.current}>{children}</OfflineQueueProvider>
  )
  const hook = await renderHook(
    (props?: { ready: boolean }) => {
      useQueueFlush(A, props?.ready ?? ready, send, FAST)
      return useOfflineQueue()
    },
    { wrapper },
  )
  const reconnect = async (status: RealtimeStatus) => {
    connection.current = status
    await hook.rerender({ ready })
  }
  return { ...hook, reconnect }
}

function unloadPrevented(): boolean {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('features/send-message : file hors ligne et reprise (MSG-10, ADR 0056 décision 8)', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine')
  })

  it('MSG-10 : hors ligne, rien ne part ; à la reconnexion, chaque message part dans l’ordre, un à la fois', async () => {
    const pending: ((result: SendResult) => void)[] = []
    const send = vi.fn<(body: string) => Promise<SendResult>>(
      () =>
        new Promise<SendResult>((resolve) => {
          pending.push(resolve)
        }),
    )
    const { result, act, reconnect } = await mount(send)
    expect(result.current.offline).toBe(true)

    await act(() => {
      result.current.enqueue(A, 'Un')
      result.current.enqueue(A, 'Deux')
    })
    expect(send).not.toHaveBeenCalled()

    await reconnect('restored')
    await vi.waitFor(() => {
      expect(send.mock.calls).toEqual([['Un']])
    })
    await act(() => {
      pending[0]?.(OK)
    })
    await vi.waitFor(() => {
      expect(send.mock.calls).toEqual([['Un'], ['Deux']])
    })
    await act(() => {
      pending[1]?.(OK)
    })
    await vi.waitFor(() => {
      expect(result.current.items).toEqual([])
    })
  })

  it('MSG-10, TRN-15 : une coupure pendant la reprise garde le message, renvoyé (scellé à neuf) à la reconnexion suivante', async () => {
    const pending: ((result: SendResult) => void)[] = []
    const send = vi
      .fn<(body: string) => Promise<SendResult>>()
      .mockImplementationOnce(
        () =>
          new Promise<SendResult>((resolve) => {
            pending.push(resolve)
          }),
      )
      .mockResolvedValue(OK)
    const { result, act, reconnect } = await mount(send, true, 'live')
    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })

    await reconnect('cut')
    await act(() => {
      pending[0]?.({ ok: false, reason: 'network' })
    })
    // Coupé : ni l'échéance de la relance ni rien d'autre ne fait partir le message.
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(send).toHaveBeenCalledOnce()
    expect(result.current.items).toHaveLength(1)

    await reconnect('restored')
    await vi.waitFor(() => {
      expect(result.current.items).toEqual([])
    })
    expect(send.mock.calls).toEqual([['Un'], ['Un']])
  })

  it('MSG-10, Review Focus 4 : un refus NOT_FRIENDS met le message en échec, sans reprise ; le suivant part', async () => {
    const send = vi
      .fn<(body: string) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'not_friends' })
      .mockResolvedValue(OK)
    const { result, act, reconnect } = await mount(send)
    await act(() => {
      result.current.enqueue(A, 'Un')
      result.current.enqueue(A, 'Deux')
    })

    await reconnect('live')
    await vi.waitFor(() => {
      expect(result.current.items).toEqual([
        {
          localId: expect.any(String) as string,
          conversationId: A,
          body: 'Un',
          failure: { ok: false, reason: 'not_friends' },
        },
      ])
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send.mock.calls).toEqual([['Un'], ['Deux']])
  })

  it('GRP-12 : tant que la cible n’est pas lisible (journal en vérification), rien ne part', async () => {
    const send = vi.fn(() => Promise.resolve(OK))
    const { result, act, reconnect } = await mount(send, false)
    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await reconnect('live')
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).not.toHaveBeenCalled()
  })

  it('MSG-10 : beforeunload avertit tant qu’un message attend ; un message en échec n’avertit plus', async () => {
    const send = vi.fn(() => Promise.resolve<SendResult>({ ok: false, reason: 'not_friends' }))
    const { result, act, reconnect } = await mount(send)
    expect(unloadPrevented()).toBe(false)

    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    expect(unloadPrevented()).toBe(true)

    await reconnect('live')
    await vi.waitFor(() => {
      expect(unloadPrevented()).toBe(false)
    })
  })

  it('ADR 0056 (décision 25) : un échec réseau sans coupure relance la reprise après un délai, sans attendre de reconnexion', async () => {
    const send = vi
      .fn<(body: string) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'network' })
      .mockResolvedValue(OK)
    const { result, act } = await mount(send, true, 'live')

    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })
    // Rien avant le délai (60 ms ici, 5 s en vrai) : pas de boucle serrée contre le serveur.
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(send).toHaveBeenCalledOnce()
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledTimes(2)
      expect(result.current.items).toEqual([])
    })
  })

  it('ADR 0056 (décision 25) : 5 secondes après un échec réseau, et les secondes de Retry-After', () => {
    expect(FLUSH_DELAYS).toEqual({ networkRetryMs: 5_000, secondMs: 1_000 })
  })

  it('ADR 0056 (décision 25), SEC-10 : une reconnexion ne lève pas la suspension d’une limite de débit', async () => {
    const send = vi
      .fn<(body: string) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'rate_limited', retryAfterSeconds: 15 })
      .mockResolvedValue(OK)
    const { result, act, reconnect } = await mount(send, true, 'live')
    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })

    await reconnect('cut')
    await reconnect('restored')
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).toHaveBeenCalledOnce()
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledTimes(2)
      expect(result.current.items).toEqual([])
    })
  })

  it('A06 : une échéance nulle (serveur fautif) vaut une seconde ; la reprise ne boucle pas', async () => {
    const send = vi.fn(() =>
      Promise.resolve<SendResult>({ ok: false, reason: 'rate_limited', retryAfterSeconds: 0 }),
    )
    const { result, act } = await mount(send, true, 'live')
    await act(() => {
      result.current.enqueue(A, 'Un')
    })

    await new Promise((resolve) => setTimeout(resolve, 100))
    // Une seconde vaut 20 ms ici : six envois au plus en 100 ms.
    expect(send.mock.calls.length).toBeLessThanOrEqual(6)
    expect(result.current.items.map((item) => item.failure)).toEqual([null])
  })

  it('React : une reprise démontée pendant sa suspension ne relance rien', async () => {
    const send = vi.fn(() => Promise.resolve<SendResult>({ ok: false, reason: 'network' }))
    const { result, act, unmount } = await mount(send, true, 'live')
    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })

    await unmount()
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(send).toHaveBeenCalledOnce()
  })

  it('ADR 0056 (décision 25), SEC-10 : une limite de débit suspend la reprise jusqu’à l’échéance, le message en attente', async () => {
    const send = vi
      .fn<(body: string) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'rate_limited', retryAfterSeconds: 10 })
      .mockResolvedValue(OK)
    const { result, act } = await mount(send, true, 'live')

    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })
    // 10 s à 20 ms la seconde : rien avant 200 ms, et le message reste en attente, sans échec.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).toHaveBeenCalledOnce()
    expect(result.current.items.map((item) => item.failure)).toEqual([null])
    await vi.waitFor(() => {
      expect(result.current.items).toEqual([])
    })
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('A10 : une erreur inattendue pendant la reprise met le message en échec UNEXPECTED, sans reprise', async () => {
    const send = vi.fn(() => Promise.reject(new Error('stockage')))
    const { result, act } = await mount(send, true, 'live')

    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(result.current.items.map((item) => item.failure)).toEqual([
        { ok: false, reason: 'refused', code: 'UNEXPECTED' },
      ])
    })
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(send).toHaveBeenCalledOnce()
  })

  it('MSG-10 : navigateur hors ligne (événement offline), rien ne part et le bandeau s’affiche ; en ligne, tout repart', async () => {
    const send = vi.fn(() => Promise.resolve(OK))
    const { result, act } = await mount(send, true, 'live')
    try {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
      await act(() => {
        window.dispatchEvent(new Event('offline'))
      })
      expect(result.current.offline).toBe(true)
      expect(result.current.offlineNotice).toBe(true)
      await act(() => {
        result.current.enqueue(A, 'Un')
      })
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(send).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(navigator, 'onLine')
    }
    await act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await vi.waitFor(() => {
      expect(result.current.items).toEqual([])
    })
    expect(result.current.offlineNotice).toBe(false)
  })

  it('MSG-10 : un retour en ligne pendant un envoi ne le double pas', async () => {
    const pending: ((result: SendResult) => void)[] = []
    const send = vi.fn<(body: string) => Promise<SendResult>>(
      () =>
        new Promise<SendResult>((resolve) => {
          pending.push(resolve)
        }),
    )
    const { result, act, reconnect } = await mount(send, true, 'live')
    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })

    await reconnect('cut')
    await reconnect('restored')
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).toHaveBeenCalledOnce()
    await act(() => {
      pending[0]?.(OK)
    })
    await vi.waitFor(() => {
      expect(result.current.items).toEqual([])
    })
    expect(send).toHaveBeenCalledOnce()
  })

  it('MSG-10 : une reprise démontée puis remontée pendant un envoi ne renvoie pas le même message', async () => {
    const pending: ((result: SendResult) => void)[] = []
    const send = vi.fn<(body: string) => Promise<SendResult>>(
      () =>
        new Promise<SendResult>((resolve) => {
          pending.push(resolve)
        }),
    )
    const queue: { current: ReturnType<typeof useOfflineQueue> | null } = { current: null }
    const remount: { current: () => void } = { current: () => undefined }
    function Flusher() {
      useQueueFlush(A, true, send, FAST)
      return null
    }
    function Probe() {
      queue.current = useOfflineQueue()
      const [key, setKey] = useState(0)
      remount.current = () => {
        setKey((value) => value + 1)
      }
      return <Flusher key={key} />
    }
    const screen = await render(
      <OfflineQueueProvider connection="live">
        <Probe />
      </OfflineQueueProvider>,
    )
    await screen.rerender(
      <OfflineQueueProvider connection="live">
        <Probe />
      </OfflineQueueProvider>,
    )
    queue.current?.enqueue(A, 'Un')
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })

    remount.current()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).toHaveBeenCalledOnce()
    pending[0]?.(OK)
    await vi.waitFor(() => {
      expect(queue.current?.items).toEqual([])
    })
    expect(send).toHaveBeenCalledOnce()
  })

  it('ADR 0056 (décision 27) : discard retire un message refusé de la file', async () => {
    const send = vi.fn(() => Promise.resolve<SendResult>({ ok: false, reason: 'not_friends' }))
    const { result, act } = await mount(send, true, 'live')
    await act(() => {
      result.current.enqueue(A, 'Un')
    })
    await vi.waitFor(() => {
      expect(result.current.items).toHaveLength(1)
      expect(result.current.items[0]?.failure).not.toBeNull()
    })
    const [failed] = result.current.items
    await act(() => {
      result.current.discard(failed?.localId ?? '')
    })
    expect(result.current.items).toEqual([])
  })

  // KEY-41 : aucun stockage web n'est atteignable hors de shared/crypto (règle ESLint no-restricted-globals) ; la file
  // vit dans l'état React. Restent l'adresse et le titre.
  it('KEY-41 : le texte en attente n’apparaît ni dans l’adresse ni dans le titre du document', async () => {
    const { result, act } = await mount(() => Promise.resolve(OK))

    await act(() => {
      result.current.enqueue(A, 'Texte clair')
    })

    expect(result.current.items.map((item) => item.body)).toEqual(['Texte clair'])
    expect(`${window.location.href} ${document.title}`).not.toContain('Texte clair')
  })
})
