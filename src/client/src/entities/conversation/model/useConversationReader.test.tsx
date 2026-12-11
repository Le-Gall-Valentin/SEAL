import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { Conversation } from '../api/IConversationsApi'
import { ConversationsApiProvider } from './conversationsPort'
import { useConversationReader } from './useConversationReader'
import { conversationKey } from './useConversations'

const ID = '0193a1b2-0000-7000-8000-000000000001'
const view = (lastSenderSeq: number): Conversation => ({
  id: ID,
  type: 'DIRECT',
  name: null,
  members: [],
  createdAt: new Date(0),
  lastServerSeq: 0,
  lastSenderSeq,
  memberships: [],
  lastEnvelope: null,
  unreadCount: 0,
  left: false,
})

describe('entities/conversation : relecture de la vue (7.5 étape 1, ADR 0047 point 3)', () => {
  it('7.5 : la vue se relit au serveur, même en cache, et remplace le détail', async () => {
    const client = new QueryClient()
    client.setQueryData(conversationKey(ID), view(1))
    let reads = 0
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ConversationsApiProvider
          api={{
            list: () => Promise.reject(new Error('non attendu')),
            get: () => ((reads += 1), Promise.resolve(view(7))),
          }}
        >
          {children}
        </ConversationsApiProvider>
      </QueryClientProvider>
    )
    const { result } = await renderHook(() => useConversationReader(), { wrapper })

    await expect(result.current(ID)).resolves.toMatchObject({ lastSenderSeq: 7 })
    expect(reads).toBe(1)
    expect(client.getQueryData<Conversation>(conversationKey(ID))?.lastSenderSeq).toBe(7)
  })
})
