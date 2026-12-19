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
import { AuthorityApiProvider } from '@/entities/authority'
import { KeyStoreProvider } from '@/entities/keyring'
import {
  CurrentPreferencesProvider,
  DEFAULT_PREFERENCES,
  type Preferences,
} from '@/entities/preferences'
import type { KeyStore } from '@/shared/crypto'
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
const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const never = () => Promise.reject(new Error('non attendu'))
const STORE: KeyStore = {
  loadKeyring: never,
  saveKeyring: never,
  loadCertificate: never,
  loadAuthority: never,
  loadContact: () => Promise.resolve(undefined),
  updateContact: never,
  loadGroupHead: () => Promise.resolve(undefined),
  advanceGroupHead: () => Promise.resolve(),
  close: () => undefined,
}

async function mount(preferences: Preferences = DEFAULT_PREFERENCES) {
  const realtime = fakeRealtime()
  const client = new QueryClient()
  client.setQueryData(['session', 'me'], {
    id: ME,
    username: 'moi',
    displayName: 'Moi',
    email: 'm@x.fr',
    status: 'ACTIVE',
    verification: { codeExpiresAt: null },
  })
  const keyReads: string[] = []
  const reads = { friends: vi.fn(), conversations: vi.fn() }
  const history = vi.fn<IMessagesApi['history']>(() => Promise.resolve({ items: [], next: null }))
  const messages: IMessagesApi = {
    history,
    certificate: () => Promise.reject(new Error('non attendu')),
    receipts: () => Promise.resolve([]),
    groupOps: () => Promise.resolve({ items: [], next: null }),
    userKeys: (userId) => {
      keyReads.push(userId)
      return Promise.resolve(undefined)
    },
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
              <AuthorityApiProvider
                api={{
                  fetchAuthority: never,
                  fetchRevocationList: never,
                  fetchTreeHead: never,
                  fetchInclusion: never,
                  fetchConsistency: never,
                }}
              >
                <MessagesApiProvider api={messages}>
                  <KeyStoreProvider api={STORE}>
                    <CurrentPreferencesProvider value={preferences}>
                      {children}
                    </CurrentPreferencesProvider>
                  </KeyStoreProvider>
                </MessagesApiProvider>
              </AuthorityApiProvider>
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
  return { realtime, reads, client, clock, history, keyReads }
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

  it('CNV-04, MSG-27 : msg.new d’un autre devient le dernier message de la liste et compte un non-lu, sans requête', async () => {
    const { realtime, client } = await mount()
    const OTHER = '0192f7a1-0000-7000-8000-0000000000b1'
    const listed = {
      id: 'c1',
      createdAt: new Date(0),
      lastEnvelope: null,
      unreadCount: 0,
      left: false,
    }
    client.setQueryData(['conversations', 'list'], [listed])

    realtime.listener()?.onEvent({
      type: 'msg.new',
      conversationId: 'c1',
      ...ENVELOPE,
      envelope: { messageId: 'm4', senderId: OTHER },
    })
    realtime.listener()?.onEvent({
      type: 'msg.new',
      conversationId: 'c1',
      ...ENVELOPE,
      serverSeq: 5,
      envelope: { messageId: 'm5', senderId: ME },
    })

    expect(client.getQueryData(['conversations', 'list'])).toMatchObject([
      { id: 'c1', unreadCount: 1, lastEnvelope: { serverSeq: 5 } },
    ])
    expect(client.getQueryState(['conversations', 'list'])?.isInvalidated).toBe(false)
  })

  it('CNV-09, ADR 0056 (décision 7) : typing montre l’auteur, sans requête ; son message efface la bulle', async () => {
    const { realtime, client, reads, clock } = await mount()
    const OTHER = '0192f7a1-0000-7000-8000-0000000000b1'
    const typists = () =>
      (client.getQueryData<{ userId: string; until: number }[]>(['typing', 'c1']) ?? []).map(
        (typist) => typist.userId,
      )

    realtime.listener()?.onEvent({ type: 'typing', conversationId: 'c1', userId: OTHER })
    expect(typists()).toEqual([OTHER])
    expect(client.getQueryData<{ until: number }[]>(['typing', 'c1'])?.[0]?.until).toBe(
      clock.at + 6_000,
    )

    realtime.listener()?.onEvent({
      type: 'msg.new',
      conversationId: 'c1',
      ...ENVELOPE,
      envelope: { messageId: 'm4', senderId: OTHER },
    })
    expect(typists()).toEqual([])
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(reads.conversations).toHaveBeenCalledOnce()
  })

  it('ACC-05 : msg.new d’un autre, onglet caché, notifie « Nouveau message » ; le sien, rien', async () => {
    const shown = vi.fn()
    vi.stubGlobal(
      'Notification',
      Object.assign(
        function FakeNotification(title: string, options: NotificationOptions) {
          shown(title, options)
        },
        { permission: 'granted' },
      ),
    )
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const OTHER = '0192f7a1-0000-7000-8000-0000000000b1'
    try {
      const { realtime } = await mount({
        ...DEFAULT_PREFERENCES,
        notifications: { desktop: true, sound: false, preview: false },
      })

      realtime.listener()?.onEvent({
        type: 'msg.new',
        conversationId: 'c1',
        ...ENVELOPE,
        envelope: { messageId: 'm5', senderId: ME },
      })
      realtime.listener()?.onEvent({
        type: 'msg.new',
        conversationId: 'c1',
        ...ENVELOPE,
        envelope: { messageId: 'm4', senderId: OTHER },
      })

      await vi.waitFor(() => {
        expect(shown).toHaveBeenCalledExactlyOnceWith('SEAL', {
          body: 'Nouveau message',
          tag: 'c1',
          icon: '/favicon.svg',
        })
      })
    } finally {
      visibility.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('CNV-04 : msg.new d’une conversation absente de la liste la rend périmée', async () => {
    const { realtime, client } = await mount()
    client.setQueryData(['conversations', 'list'], [])

    realtime.listener()?.onEvent({ type: 'msg.new', conversationId: 'c9', ...ENVELOPE })

    await vi.waitFor(() => {
      expect(client.getQueryState(['conversations', 'list'])?.isInvalidated).toBe(true)
    })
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

  it('KEY-51 : key.changed d’un contact relit ses clés sous la garde d’activité, pour l’inscrire au registre', async () => {
    const { realtime, keyReads } = await mount()

    act()
    realtime.listener()?.onEvent({ type: 'key.changed', userId: 'u1' })

    await vi.waitFor(() => {
      expect(keyReads).toEqual(['u1'])
    })
  })

  it('NR-05 : receipt.new ajoute les accusés relayés à ceux d’un message déjà lus', async () => {
    const { realtime, client } = await mount()
    const message = '0193a1b2-0000-7000-8000-000000000009'
    client.setQueryData(['receipts', message], [])
    const relayed = {
      kind: 1,
      messageId: message,
      conversationId: '0193a1b2-0000-7000-8000-000000000003',
      recipientId: '0192f7a1-ffff-7000-8000-00000000a11c',
      recipientCertSerial: 'A'.repeat(22),
      payloadHash: 'A'.repeat(43),
      at: '2026-12-02T10:00:00Z',
      signature: 'A'.repeat(86),
    }

    realtime.listener()?.onEvent({ type: 'receipt.new', receipts: [relayed] })

    await vi.waitFor(() => {
      expect(client.getQueryData(['receipts', message])).toEqual([
        { ...relayed, at: Date.parse(relayed.at) },
      ])
    })
  })

  it('GRP-10, ADR 0051 : group.op range l’opération au journal en cache et rend la liste à relire', async () => {
    const { realtime, client } = await mount()
    const group = '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9'
    client.setQueryData(['group-ops', group], [])
    const relayed = {
      conversationId: group,
      seq: 1,
      actorId: ME,
      type: 1,
      prevHash: 'A'.repeat(43),
      actorCertSerial: 'A'.repeat(22),
      targets: [ME, '0192f7a1-ffff-7000-8000-000000000b0b'],
      name: 'Ski',
      at: '2026-12-03T10:00:00.000Z',
      signature: 'A'.repeat(86),
    }

    realtime.listener()?.onEvent({ type: 'group.op', op: relayed })

    await vi.waitFor(() => {
      expect(client.getQueryData(['group-ops', group])).toEqual([
        { ...relayed, at: Date.parse(relayed.at) },
      ])
    })
    expect(client.getQueryState(['conversations'])?.isInvalidated ?? true).toBe(true)
  })

  it('KEY-34 : key.changed pour soi relance la vérification des clés de l’appareil', async () => {
    const { realtime, client, keyReads } = await mount()

    realtime.listener()?.onEvent({ type: 'key.changed', userId: ME })

    await vi.waitFor(() => {
      expect(client.getQueryData(['keyring', ME, 'recheck'])).toBe(true)
    })
    expect(keyReads).toEqual([])
  })

  it('TRN-15, A10 : un rattrapage en échec ne laisse aucun rejet non géré et repart à la prochaine action', async () => {
    const { realtime, client, history } = await mount()
    client.setQueryData(messagesKey('c1'), { items: [ENVELOPE], older: null })
    history.mockRejectedValueOnce(new Error('réseau'))

    act()
    realtime.listener()?.onOpen()
    await vi.waitFor(() => {
      expect(history).toHaveBeenCalledTimes(1)
    })
    act()

    await vi.waitFor(() => {
      expect(history).toHaveBeenCalledTimes(2)
    })
  })
})
