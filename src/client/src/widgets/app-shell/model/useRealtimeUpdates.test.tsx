import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import {
  type IRealtimeApi,
  RealtimeApiProvider,
  type RealtimeListener,
  SessionApiProvider,
} from '@/entities/session'
import { type IMessagesApi, MessagesApiProvider, messagesKey } from '@/entities/message'
import { ClockProvider } from '@/shared/lib'
import { useRealtimeUpdates } from './useRealtimeUpdates'

function fakeRealtime() {
  const listeners: RealtimeListener[] = []
  const api: IRealtimeApi = {
    connect: (listener) => {
      listeners.push(listener)
      return () => undefined
    },
    send: () => Promise.reject(new Error('hors ligne')),
  }
  return { api, listener: () => listeners[0] }
}

function act(): void {
  window.dispatchEvent(new PointerEvent('pointerdown'))
}

/** Les deux listes, montées comme à l'écran, avec le nombre de lectures de chacune. */
async function mount() {
  const realtime = fakeRealtime()
  const client = new QueryClient()
  const reads = { friends: vi.fn(), conversations: vi.fn() }
  const history = vi.fn<IMessagesApi['history']>(() => Promise.resolve({ items: [], next: null }))
  const messages: IMessagesApi = {
    history,
    certificate: () => Promise.reject(new Error('non attendu')),
    userKeys: () => Promise.reject(new Error('non attendu')),
  }
  const clock = {
    at: Date.now(),
    now() {
      return this.at
    },
  }
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <ClockProvider clock={clock}>
          <SessionApiProvider
            api={{ me: () => Promise.resolve(null), reloadCsrf: () => Promise.resolve() }}
          >
            <RealtimeApiProvider api={realtime.api}>
              <MessagesApiProvider api={messages}>{children}</MessagesApiProvider>
            </RealtimeApiProvider>
          </SessionApiProvider>
        </ClockProvider>
      </QueryClientProvider>
    )
  }
  await renderHook(
    () => {
      useRealtimeUpdates()
      useQuery({ queryKey: ['friends', 'received'], queryFn: () => (reads.friends(), []) })
      useQuery({
        queryKey: ['conversations', 'detail', 'c1'],
        queryFn: () => (reads.conversations(), {}),
      })
    },
    { wrapper: Wrapper },
  )
  await vi.waitFor(() => {
    expect(reads.friends).toHaveBeenCalledOnce()
    expect(reads.conversations).toHaveBeenCalledOnce()
  })
  return { realtime, reads, client, clock, history }
}

describe('widgets/app-shell : mises à jour en direct (FRD-04, CNV-04, TRN-15)', () => {
  it('FRD-04 : friend.request relit les invitations après le court regroupement, si l’utilisateur vient d’agir', async () => {
    const { realtime, reads } = await mount()

    act()
    realtime.listener()?.onEvent({ type: 'friend.request', requestId: 'r' })

    await vi.waitFor(() => {
      expect(reads.friends).toHaveBeenCalledTimes(2)
    })
    expect(reads.conversations).toHaveBeenCalledOnce()
  })

  it('CNV-04 : conv.update relit la conversation ouverte', async () => {
    const { realtime, reads } = await mount()

    act()
    realtime.listener()?.onEvent({ type: 'conv.update', conversationId: 'c1' })

    await vi.waitFor(() => {
      expect(reads.conversations).toHaveBeenCalledTimes(2)
    })
    expect(reads.friends).toHaveBeenCalledOnce()
  })

  it('TRN-15 : une reconnexion relit amis et conversations', async () => {
    const { realtime, reads } = await mount()

    act()
    realtime.listener()?.onOpen()

    await vi.waitFor(() => {
      expect(reads.friends).toHaveBeenCalledTimes(2)
      expect(reads.conversations).toHaveBeenCalledTimes(2)
    })
  })

  it('AUTH-52, ADR 0043 (point 4) : une action d’il y a plus d’une minute ne suffit pas ; la prochaine relit', async () => {
    const { realtime, reads, client, clock } = await mount()
    act()
    clock.at += 61_000

    realtime.listener()?.onEvent({ type: 'friend.update', userId: 'u' })
    await new Promise((resolve) => setTimeout(resolve, 400))

    expect(reads.friends).toHaveBeenCalledOnce()
    expect(client.getQueryState(['friends', 'received'])?.isInvalidated).toBe(true)
    act()
    await vi.waitFor(() => {
      expect(reads.friends).toHaveBeenCalledTimes(2)
    })
  })

  it('AUTH-52, ADR 0044 (décision 2) : une connexion tombée ne rouvre qu’après une action récente', async () => {
    const { realtime, clock } = await mount()
    const resume = vi.fn()
    act()
    clock.at += 61_000

    realtime.listener()?.beforeReconnect(resume)
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(resume).not.toHaveBeenCalled()

    act()
    expect(resume).toHaveBeenCalledOnce()
  })

  const ENVELOPE = {
    serverSeq: 4,
    serverReceivedAt: 1_764_400_000_000,
    envelope: { messageId: 'm4' },
  }

  it('MSG-27, AUTH-52 : msg.new range le message dans la conversation chargée, sans aucune lecture', async () => {
    const { realtime, reads, client, history } = await mount()
    client.setQueryData(messagesKey('c1'), { items: [], older: null })

    realtime.listener()?.onEvent({ type: 'msg.new', conversationId: 'c1', ...ENVELOPE })

    expect(client.getQueryData(messagesKey('c1'))).toEqual({ items: [ENVELOPE], older: null })
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(history).not.toHaveBeenCalled()
    expect(reads.conversations).toHaveBeenCalledOnce()
  })

  it('KEY-34 : key.changed rend périmés les certificats et les clés du titulaire, sans les relire', async () => {
    const { realtime, client } = await mount()
    client.setQueryData(['certificates', 'AAAA'], {})
    client.setQueryData(['userKeys', 'u1'], {})
    client.setQueryData(['userKeys', 'u2'], {})

    realtime.listener()?.onEvent({ type: 'key.changed', userId: 'u1' })

    await vi.waitFor(() => {
      expect(client.getQueryState(['certificates', 'AAAA'])?.isInvalidated).toBe(true)
    })
    expect(client.getQueryState(['userKeys', 'u1'])?.isInvalidated).toBe(true)
    expect(client.getQueryState(['userKeys', 'u2'])?.isInvalidated).toBe(false)
  })

  it('TRN-15 : une reconnexion rattrape chaque conversation chargée par after, sous la garde d’activité', async () => {
    const { realtime, client, history } = await mount()
    client.setQueryData(messagesKey('c1'), { items: [ENVELOPE], older: null })

    act()
    realtime.listener()?.onOpen()

    await vi.waitFor(() => {
      expect(history).toHaveBeenCalledWith('c1', { after: 4 })
    })
  })
})
