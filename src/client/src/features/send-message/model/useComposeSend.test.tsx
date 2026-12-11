import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { RealtimeStatus } from '@/entities/session'
import { OfflineQueueProvider, useOfflineQueue } from './offlineQueueStore'
import type { SendResult } from './sendMessage'
import { useComposeSend } from './useConversationSend'

const A = '0193a1b2-0000-7000-8000-0000000000aa'
const B = '0193a1b2-0000-7000-8000-0000000000bb'
const OK: SendResult = {
  ok: true,
  senderSeq: 1,
  messageId: '0193a1b2-0000-7000-8000-000000000001',
  serverSeq: 1,
  serverReceivedAt: 0,
}

async function mount(connection: RealtimeStatus, conversationId = A, ready = true) {
  const send = vi.fn<(body: string) => Promise<SendResult>>(() => Promise.resolve(OK))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <OfflineQueueProvider connection={connection}>{children}</OfflineQueueProvider>
  )
  const hook = await renderHook(
    () => ({ compose: useComposeSend(conversationId, send, ready), queue: useOfflineQueue() }),
    { wrapper },
  )
  return { ...hook, send }
}

describe('features/send-message : envoi ou file (MSG-10, ADR 0056 décision 8)', () => {
  it('MSG-10 : hors ligne, le texte rejoint la file sans rien sceller ni envoyer', async () => {
    const { result, act, send } = await mount('cut')
    let outcome: unknown
    await act(async () => {
      outcome = await result.current.compose('Bonjour')
    })
    expect(outcome).toEqual({ ok: true, queued: true })
    expect(send).not.toHaveBeenCalled()
    expect(result.current.queue.items.map((item) => item.body)).toEqual(['Bonjour'])
  })

  it('MSG-10 : en ligne, il part tout de suite', async () => {
    const { result, send } = await mount('live')
    await expect(result.current.compose('Bonjour')).resolves.toEqual(OK)
    expect(send).toHaveBeenCalledExactlyOnceWith('Bonjour')
    expect(result.current.queue.items).toEqual([])
  })

  it('GRP-12, ADR 0056 (décision 31) : pendant la vérification du journal du groupe, le texte attend dans la file', async () => {
    const { result, act, send } = await mount('live', A, false)
    let outcome: unknown
    await act(async () => {
      outcome = await result.current.compose('Premier')
    })
    expect(outcome).toEqual({ ok: true, queued: true })
    expect(send).not.toHaveBeenCalled()
    expect(result.current.queue.items.map((item) => item.body)).toEqual(['Premier'])
  })

  it('MSG-10 : en ligne mais derrière un message qui attend dans la conversation, il le suit dans la file', async () => {
    const { result, act, send } = await mount('live')
    await act(() => {
      result.current.queue.enqueue(A, 'Premier')
      result.current.queue.enqueue(B, 'Ailleurs')
    })
    await act(async () => {
      await result.current.compose('Second')
    })
    expect(send).not.toHaveBeenCalled()
    expect(result.current.queue.items.map((item) => item.body)).toEqual([
      'Premier',
      'Ailleurs',
      'Second',
    ])
  })
})
