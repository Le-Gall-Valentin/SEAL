import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { Conversation } from '../api/IConversationsApi'
import {
  cachedConversation,
  CONVERSATIONS_KEY,
  conversationKey,
  recordIncomingMessage,
} from './useConversations'

const id = (n: number) => `0193a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`

function conversation(n: number, overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: id(n),
    type: 'GROUP',
    name: `Groupe ${String(n)}`,
    members: [],
    createdAt: new Date(Date.UTC(2026, 10, n)),
    lastServerSeq: 4,
    lastSenderSeq: null,
    memberships: [],
    lastEnvelope: null,
    unreadCount: 1,
    left: false,
    ...overrides,
  }
}

const message = (n: number, serverSeq: number) => ({
  conversationId: id(n),
  serverSeq,
  serverReceivedAt: Date.UTC(2026, 10, 30, 12, 0),
  envelope: { messageId: `m${String(serverSeq)}` },
})

describe('entities/conversation : message reçu en temps réel (CNV-04, MSG-27, AUTH-52)', () => {
  it('CNV-04 : msg.new devient le dernier message, compte un non-lu et remonte la conversation, sans requête', () => {
    const client = new QueryClient()
    client.setQueryData(CONVERSATIONS_KEY, [conversation(2), conversation(1)])
    client.setQueryData(conversationKey(id(1)), conversation(1))

    expect(recordIncomingMessage(client, message(1, 5), true)).toBe(true)

    const list = client.getQueryData<Conversation[]>(CONVERSATIONS_KEY)
    expect(list?.map((c) => c.id)).toEqual([id(1), id(2)])
    expect(list?.[0]).toMatchObject({
      unreadCount: 2,
      left: false,
      lastEnvelope: { serverSeq: 5, envelope: { messageId: 'm5' } },
    })
    expect(client.getQueryData<Conversation>(conversationKey(id(1)))?.unreadCount).toBe(2)
  })

  it('ADR 0046 décision 10 : lastServerSeq ne bouge pas, pour qu’un nouveau membre fasse relire les périodes', () => {
    const client = new QueryClient()
    client.setQueryData(CONVERSATIONS_KEY, [conversation(1)])

    recordIncomingMessage(client, message(1, 5), true)

    expect(client.getQueryData<Conversation[]>(CONVERSATIONS_KEY)?.[0]?.lastServerSeq).toBe(4)
  })

  it('CNV-04 : son propre message ne compte pas ; un message déjà connu ou plus ancien ne change rien', () => {
    const client = new QueryClient()
    const known = conversation(1, {
      lastEnvelope: { serverSeq: 5, serverReceivedAt: 0, envelope: { messageId: 'm5' } },
    })
    client.setQueryData(CONVERSATIONS_KEY, [known])

    recordIncomingMessage(client, message(1, 5), true)
    recordIncomingMessage(client, message(1, 3), true)
    recordIncomingMessage(client, message(1, 6), false)

    expect(client.getQueryData<Conversation[]>(CONVERSATIONS_KEY)?.[0]).toMatchObject({
      unreadCount: 1,
      left: false,
      lastEnvelope: { serverSeq: 6 },
    })
  })

  it('CNV-04 : une conversation absente de la liste lue le signale, pour une relecture', () => {
    const client = new QueryClient()
    client.setQueryData(CONVERSATIONS_KEY, [conversation(2)])

    expect(recordIncomingMessage(client, message(1, 5), true)).toBe(false)
    expect(recordIncomingMessage(new QueryClient(), message(1, 5), true)).toBe(false)
  })
})

describe('entities/conversation : conversation de la liste en cache (ACC-05)', () => {
  it('ACC-05 : la conversation de la liste lue, sans requête ; inconnue ou liste non lue, rien', () => {
    const client = new QueryClient()
    expect(cachedConversation(client, id(1))).toBeUndefined()

    client.setQueryData(CONVERSATIONS_KEY, [conversation(2), conversation(1)])

    expect(cachedConversation(client, id(1))?.name).toBe('Groupe 1')
    expect(cachedConversation(client, id(3))).toBeUndefined()
  })
})
