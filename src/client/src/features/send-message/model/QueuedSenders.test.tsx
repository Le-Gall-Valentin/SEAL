import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { Conversation } from '@/entities/conversation'
import { OfflineQueueProvider, type OfflineQueue, useOfflineQueue } from './offlineQueueStore'
import type { SendResult } from './sendMessage'
import { QueuedSenders } from './QueuedSenders'

const ME = '0193a1b2-0000-7000-8000-00000000000a'
const GROUP = '0193a1b2-0000-7000-8000-0000000000aa'
const OK: SendResult = {
  ok: true,
  senderSeq: 1,
  messageId: '0193a1b2-0000-7000-8000-000000000001',
  serverSeq: 1,
  serverReceivedAt: 0,
}

const fake = vi.hoisted(
  (): {
    conversations: Conversation[]
    ready: boolean
    send: (body: string) => Promise<SendResult>
  } => ({
    conversations: [],
    ready: true,
    send: () => Promise.reject(new Error('non réglé')),
  }),
)

vi.mock('@/entities/conversation', async (original) => ({
  ...(await original<typeof import('@/entities/conversation')>()),
  useConversations: () => ({ data: fake.conversations }),
}))
vi.mock('./useConversationTarget', () => ({
  useConversationTarget: () => ({
    journal: { state: fake.ready ? 'verified' : 'pending' },
    ready: fake.ready,
    send: (body: string) => fake.send(body),
  }),
}))

function group(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: GROUP,
    type: 'GROUP',
    name: 'Ski',
    members: [],
    createdAt: new Date('2026-12-11T10:00:00Z'),
    lastServerSeq: 0,
    lastSenderSeq: null,
    memberships: [],
    lastEnvelope: null,
    unreadCount: 0,
    left: false,
    ...overrides,
  }
}

async function mount() {
  const queue: { current: OfflineQueue | null } = { current: null }
  function Probe() {
    queue.current = useOfflineQueue()
    return <QueuedSenders me={ME} />
  }
  const screen = await render(
    <OfflineQueueProvider connection="live">
      <Probe />
    </OfflineQueueProvider>,
  )
  const view = () => (
    <OfflineQueueProvider connection="live">
      <Probe />
    </OfflineQueueProvider>
  )
  return { queue, rerender: () => screen.rerender(view()) }
}

describe('features/send-message : reprise par conversation (MSG-10, ADR 0056 décisions 8, 27 et 31)', () => {
  it('MSG-10 : le message en attente d’une conversation listée part, même fermée', async () => {
    fake.conversations = [group()]
    fake.ready = true
    const send = vi.fn(() => Promise.resolve(OK))
    fake.send = send
    const { queue } = await mount()

    queue.current?.enqueue(GROUP, 'Bonjour')

    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledExactlyOnceWith('Bonjour')
      expect(queue.current?.items).toEqual([])
    })
  })

  it('GRP-12, ADR 0056 (décision 31) : rien ne part tant que le journal du groupe se vérifie ; vérifié, il part', async () => {
    fake.conversations = [group()]
    fake.ready = false
    const send = vi.fn(() => Promise.resolve(OK))
    fake.send = send
    const { queue, rerender } = await mount()

    queue.current?.enqueue(GROUP, 'Bonjour')
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(send).not.toHaveBeenCalled()

    fake.ready = true
    await rerender()
    await vi.waitFor(() => {
      expect(send).toHaveBeenCalledOnce()
      expect(queue.current?.items).toEqual([])
    })
  })

  it('CNV-07, ADR 0056 (décision 27) : dans un groupe quitté, le message échoue sans être envoyé', async () => {
    fake.conversations = [group({ left: true })]
    fake.ready = false
    const send = vi.fn(() => Promise.resolve(OK))
    fake.send = send
    const { queue } = await mount()

    queue.current?.enqueue(GROUP, 'Bonjour')

    await vi.waitFor(() => {
      expect(queue.current?.items.map((item) => item.failure)).toEqual([
        { ok: false, reason: 'refused', code: 'NOT_FOUND' },
      ])
    })
    expect(send).not.toHaveBeenCalled()
  })

  it('MSG-10 : une conversation absente de la liste garde son message en attente', async () => {
    fake.conversations = []
    fake.ready = true
    const send = vi.fn(() => Promise.resolve(OK))
    fake.send = send
    const { queue } = await mount()

    queue.current?.enqueue(GROUP, 'Bonjour')
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(send).not.toHaveBeenCalled()
    expect(queue.current?.items.map((item) => item.failure)).toEqual([null])
  })
})
