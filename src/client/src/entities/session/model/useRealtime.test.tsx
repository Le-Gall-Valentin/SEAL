import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { ApiError, isMfaRequired, NetworkError } from '@/shared/lib'
import type { IRealtimeApi, RealtimeEvent, RealtimeListener } from '../api/IRealtimeApi'
import type { Account } from '../api/ISessionApi'
import { RealtimeApiProvider } from './realtimePort'
import { SessionApiProvider } from './sessionApiPort'
import { SESSION_QUERY_KEY } from './useCurrentAccount'
import { useRealtime } from './useRealtime'

function fakeRealtime() {
  const listeners: RealtimeListener[] = []
  const disconnect = vi.fn()
  const api: IRealtimeApi = {
    connect: (listener) => {
      listeners.push(listener)
      return disconnect
    },
    send: () => Promise.reject(new Error('hors ligne')),
  }
  return { api, listeners, disconnect }
}

const ACTIVE = { id: 'compte' } as unknown as Account

function wrapper(
  client: QueryClient,
  api: IRealtimeApi,
  me: () => Promise<Account | null> = () => Promise.resolve(ACTIVE),
) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <SessionApiProvider api={{ me, reloadCsrf: () => Promise.resolve() }}>
          <RealtimeApiProvider api={api}>{children}</RealtimeApiProvider>
        </SessionApiProvider>
      </QueryClientProvider>
    )
  }
}

const immediately = (resume: () => void) => {
  resume()
}

describe('entities/session : connexion temps réel liée à la session (TRN-12)', () => {
  it('TRN-10 : une seule connexion, fermée au démontage', async () => {
    const realtime = fakeRealtime()
    const { unmount } = await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      { wrapper: wrapper(new QueryClient(), realtime.api) },
    )

    expect(realtime.listeners).toHaveLength(1)
    await unmount()
    expect(realtime.disconnect).toHaveBeenCalledOnce()
  })

  it('TRN-15, ADR 0044 (décision 6) : cut puis restored, effacé après 3 s, sans aucune requête', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const realtime = fakeRealtime()
      const me = vi.fn(() => Promise.resolve(ACTIVE))
      const { result, act } = await renderHook(
        () => useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately }),
        { wrapper: wrapper(new QueryClient(), realtime.api, me) },
      )
      expect(result.current).toBe('live')

      await act(() => {
        realtime.listeners[0]?.onStatus('cut')
      })
      expect(result.current).toBe('cut')
      await act(() => {
        realtime.listeners[0]?.onStatus('restored')
      })
      expect(result.current).toBe('restored')
      await act(() => {
        vi.advanceTimersByTime(2_999)
      })
      expect(result.current).toBe('restored')
      await act(() => {
        vi.advanceTimersByTime(1)
      })

      expect(result.current).toBe('live')
      expect(me).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('ADR 0048 décision 13 : après trois refus (4429), la connexion ne se rouvre plus et le bandeau s’efface', async () => {
    const realtime = fakeRealtime()
    const { result, act } = await renderHook(
      () => useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately }),
      { wrapper: wrapper(new QueryClient(), realtime.api) },
    )

    await act(() => {
      realtime.listeners[0]?.onStatus('cut')
    })
    expect(result.current).toBe('cut')
    await act(() => {
      realtime.listeners[0]?.onEnd('refused')
    })

    expect(result.current).toBe('live')
  })

  it('FRD-04, TRN-15 : événements et (re)connexions vont aux rappels du moment', async () => {
    const realtime = fakeRealtime()
    const first = vi.fn()
    const latest = vi.fn()
    const onOpen = vi.fn()
    const { rerender } = await renderHook(
      (props?: { onEvent: (event: RealtimeEvent) => void }) => {
        useRealtime({ onEvent: props?.onEvent ?? first, onOpen, beforeReconnect: immediately })
      },
      { wrapper: wrapper(new QueryClient(), realtime.api), initialProps: { onEvent: first } },
    )
    await rerender({ onEvent: latest })

    realtime.listeners[0]?.onEvent({ type: 'conv.update', conversationId: 'c' })
    realtime.listeners[0]?.onOpen()

    expect(realtime.listeners).toHaveLength(1)
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledExactlyOnceWith({ type: 'conv.update', conversationId: 'c' })
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('AUTH-53, TRN-12 : une session finie côté serveur termine la session du client', async () => {
    const realtime = fakeRealtime()
    const client = new QueryClient()
    client.setQueryData(SESSION_QUERY_KEY, { id: 'compte' })
    client.setQueryData(['friends', 'list'], [])
    await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      { wrapper: wrapper(client, realtime.api, () => Promise.resolve(null)) },
    )

    realtime.listeners[0]?.onEnd('session')

    // Échec fermé : les données lues sous le compte sont oubliées tout de suite, avant la réponse de /me.
    expect(client.getQueryData(['friends', 'list'])).toBeUndefined()
    await vi.waitFor(() => {
      expect(client.getQueryData(SESSION_QUERY_KEY)).toBeNull()
    })
  })

  it('AUTH-24, ADR 0055 (décision 13) : fermée parce que la session attend le code TOTP, la garde mène à Verification-2FA', async () => {
    const realtime = fakeRealtime()
    const client = new QueryClient()
    client.setQueryData(SESSION_QUERY_KEY, ACTIVE)
    client.setQueryData(['friends', 'list'], ['ami'])
    await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      {
        wrapper: wrapper(client, realtime.api, () =>
          Promise.reject(new ApiError(403, 'MFA_REQUIRED')),
        ),
      },
    )

    realtime.listeners[0]?.onEnd('session')

    expect(client.getQueryData(['friends', 'list'])).toBeUndefined()
    await vi.waitFor(() => {
      expect(isMfaRequired(client.getQueryState(SESSION_QUERY_KEY)?.error)).toBe(true)
    })
    expect(client.getQueryData(SESSION_QUERY_KEY)).not.toBeNull()
  })

  it('AUTH-53 : fermée, une relecture de /me en échec réseau termine quand même la session (échec fermé)', async () => {
    const realtime = fakeRealtime()
    const client = new QueryClient()
    client.setQueryData(SESSION_QUERY_KEY, ACTIVE)
    await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      { wrapper: wrapper(client, realtime.api, () => Promise.reject(new NetworkError())) },
    )

    realtime.listeners[0]?.onEnd('session')

    await vi.waitFor(() => {
      expect(client.getQueryData(SESSION_QUERY_KEY)).toBeNull()
    })
  })

  it('TRN-13 : des connexions refusées laissent la session ouverte', async () => {
    const realtime = fakeRealtime()
    const client = new QueryClient()
    client.setQueryData(SESSION_QUERY_KEY, { id: 'compte' })
    await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      { wrapper: wrapper(client, realtime.api) },
    )

    realtime.listeners[0]?.onEnd('refused')

    expect(client.getQueryData(SESSION_QUERY_KEY)).toEqual({ id: 'compte' })
  })

  it('AUTH-53, ADR 0044 (décision 2) : injoignable, /me est relu ; une session finie entre-temps est terminée et oubliée', async () => {
    const realtime = fakeRealtime()
    const client = new QueryClient()
    client.setQueryData(SESSION_QUERY_KEY, ACTIVE)
    client.setQueryData(['friends', 'list'], ['ami'])
    await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      { wrapper: wrapper(client, realtime.api, () => Promise.resolve(null)) },
    )

    realtime.listeners[0]?.onUnreachable()

    await vi.waitFor(() => {
      expect(client.getQueryData(SESSION_QUERY_KEY)).toBeNull()
    })
    expect(client.getQueryData(['friends', 'list'])).toBeUndefined()
  })

  it('AUTH-53, ADR 0044 (décision 2) : injoignable mais session vivante, les données restent', async () => {
    const realtime = fakeRealtime()
    const client = new QueryClient()
    client.setQueryData(SESSION_QUERY_KEY, ACTIVE)
    client.setQueryData(['friends', 'list'], ['ami'])
    const me = vi.fn(() => Promise.resolve(ACTIVE))
    await renderHook(
      () => {
        useRealtime({ onEvent: vi.fn(), onOpen: vi.fn(), beforeReconnect: immediately })
      },
      { wrapper: wrapper(client, realtime.api, me) },
    )

    realtime.listeners[0]?.onUnreachable()

    await vi.waitFor(() => {
      expect(me).toHaveBeenCalledOnce()
    })
    expect(client.getQueryData(['friends', 'list'])).toEqual(['ami'])
  })
})
