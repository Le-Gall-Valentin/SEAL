import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { RealtimeStatus } from '@/entities/session'
import type { SendResult } from './sendMessage'
import { OfflineQueueProvider, useOfflineQueue } from './offlineQueueStore'
import { useQueueFlush } from './useQueueFlush'

const A = '0193a1b2-0000-7000-8000-0000000000aa'
const OK: SendResult = {
  ok: true,
  senderSeq: 1,
  messageId: '0193a1b2-0000-7000-8000-000000000001',
  serverSeq: 1,
  serverReceivedAt: 0,
}

async function mount(send: (body: string) => Promise<SendResult>, ready = true) {
  const connection = { current: 'cut' as RealtimeStatus }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <OfflineQueueProvider connection={connection.current}>{children}</OfflineQueueProvider>
  )
  const hook = await renderHook(
    (props?: { ready: boolean }) => {
      useQueueFlush(A, props?.ready ?? ready, send)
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
    const send = vi
      .fn<(body: string) => Promise<SendResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'network' })
      .mockResolvedValue(OK)
    const { result, act, reconnect } = await mount(send)
    await act(() => {
      result.current.enqueue(A, 'Un')
    })

    await reconnect('live')
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).toHaveBeenCalledOnce()
    expect(result.current.items).toHaveLength(1)

    await reconnect('cut')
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
