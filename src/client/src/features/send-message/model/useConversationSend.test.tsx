import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { Conversation } from '@/entities/conversation'
import type { GroupState, GroupVerdict } from '@/entities/message'
import type { SendTarget } from './sendMessage'
import { useConversationSend } from './useConversationSend'

const ME = '0193a1b2-0000-7000-8000-00000000000a'
const ID = '0193a1b2-0000-7000-8000-0000000000aa'

const fake = vi.hoisted(
  (): {
    reread: Conversation | null
    readTarget: (() => Promise<SendTarget>) | null
    sent: SendTarget[]
  } => ({ reread: null, readTarget: null, sent: [] }),
)

vi.mock('@/entities/conversation', async (original) => ({
  ...(await original<typeof import('@/entities/conversation')>()),
  useConversationReader: () => () => Promise.resolve(fake.reread),
}))
vi.mock('./useSendMessage', () => ({
  useSendMessage: (_me: string, readTarget: () => Promise<SendTarget>) => {
    fake.readTarget = readTarget
    return (target: SendTarget) => {
      fake.sent.push(target)
      return Promise.resolve({ ok: false, reason: 'network' })
    }
  },
}))

function group(lastSenderSeq: number): Conversation {
  return {
    id: ID,
    type: 'GROUP',
    name: 'Ski',
    members: [],
    createdAt: new Date('2026-12-11T10:00:00Z'),
    lastServerSeq: 0,
    lastSenderSeq,
    memberships: [],
    lastEnvelope: null,
    unreadCount: 0,
    left: false,
  }
}

function verified(seq: number, members: readonly string[]): GroupVerdict {
  const group: GroupState = {
    conversationId: ID,
    seq,
    opHash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    arrivals: new Map(members.map((member) => [member, 0])),
    admin: ME,
    name: 'Ski',
  }
  return { state: 'verified', group, history: [group] }
}

describe('features/send-message : envoi d’une conversation (7.5, ADR 0047 point 3)', () => {
  it('7.5 : l’envoi vise la vue et le journal du moment ; une relecture relit la vue et prend le dernier journal', async () => {
    fake.reread = group(7)
    const { result, rerender } = await renderHook((props?: { journal: GroupVerdict }) =>
      useConversationSend(ME, group(3), props?.journal ?? verified(2, [ME, 'camille'])),
    )

    await result.current('Bonjour')
    expect(fake.sent.at(-1)).toMatchObject({ id: ID, groupSeq: 2, lastSenderSeq: 3 })
    expect(fake.sent.at(-1)?.memberIds).toEqual([ME, 'camille'])

    await rerender({ journal: verified(4, [ME, 'camille', 'inès']) })
    const target = await fake.readTarget?.()
    expect(target).toMatchObject({ id: ID, groupSeq: 4, lastSenderSeq: 7 })
    expect(target?.memberIds).toEqual([ME, 'camille', 'inès'])
  })
})
