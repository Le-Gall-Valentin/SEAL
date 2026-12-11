import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { Conversation } from '@/entities/conversation'
import type { GroupVerdict } from '@/entities/message'
import { useConversationTarget } from './useConversationTarget'

const ME = '0193a1b2-0000-7000-8000-00000000000a'

const fake = vi.hoisted((): { verdict: GroupVerdict; views: unknown[] } => ({
  verdict: { state: 'pending' },
  views: [],
}))

vi.mock('@/entities/conversation', async (original) => ({
  ...(await original<typeof import('@/entities/conversation')>()),
  useConversationReader: () => () => Promise.reject(new Error('non lu ici')),
}))
vi.mock('@/entities/message', async (original) => ({
  ...(await original<typeof import('@/entities/message')>()),
  useGroupJournal: (view: unknown) => {
    fake.views.push(view)
    return fake.verdict
  },
}))
vi.mock('./useConversationSend', () => ({
  useConversationSend: () => () => Promise.resolve({ ok: false, reason: 'network' }),
}))

function conversation(type: 'DIRECT' | 'GROUP'): Conversation {
  return {
    id: '0193a1b2-0000-7000-8000-0000000000aa',
    type,
    name: type === 'GROUP' ? 'Ski' : null,
    members: [],
    createdAt: new Date('2026-12-11T10:00:00Z'),
    lastServerSeq: 0,
    lastSenderSeq: null,
    memberships: [],
    lastEnvelope: null,
    unreadCount: 0,
    left: false,
  }
}

describe('features/send-message : cible d’une conversation (7.5, GRP-12, ADR 0056 décision 31)', () => {
  it('GRP-12 : un groupe lit son journal ; tant qu’il se vérifie, la cible n’est pas prête', async () => {
    fake.verdict = { state: 'pending' }
    fake.views = []
    const { result } = await renderHook(() => useConversationTarget(ME, conversation('GROUP')))

    expect(result.current.ready).toBe(false)
    expect(result.current.journal).toBe(fake.verdict)
    expect(fake.views.at(-1)).toEqual({
      id: '0193a1b2-0000-7000-8000-0000000000aa',
      name: 'Ski',
      members: [],
    })
  })

  it('7.5 : une directe n’a pas de journal et part tout de suite', async () => {
    fake.verdict = { state: 'pending' }
    fake.views = []
    const { result } = await renderHook(() => useConversationTarget(ME, conversation('DIRECT')))

    expect(result.current.ready).toBe(true)
    expect(fake.views.at(-1)).toBeNull()
    await expect(result.current.send('x')).resolves.toEqual({ ok: false, reason: 'network' })
  })
})
