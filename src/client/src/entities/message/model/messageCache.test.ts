import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { HistoryPage, IMessagesApi, StoredEnvelope } from '../api/IMessagesApi'
import { catchUp, mergeEnvelopes, messagesKey, receiveRealtime } from './messageCache'

const ID = '0193a1b2-0000-7000-8000-000000000003'
const item = (serverSeq: number): StoredEnvelope => ({
  serverSeq,
  serverReceivedAt: 1000 + serverSeq,
  envelope: { messageId: `m${String(serverSeq)}` },
})

describe('entities/message : enveloppes en cache (CNV-05, MSG-27, KEY-41)', () => {
  it('CNV-05 : la fusion garde un élément par serverSeq, trié', () => {
    expect(mergeEnvelopes([item(3), item(1)], [item(2), item(3)]).map((e) => e.serverSeq)).toEqual([
      1, 2, 3,
    ])
  })

  it('MSG-27 : msg.new s’ajoute à une conversation chargée, sans doublon ; une conversation non chargée l’ignore', () => {
    const client = new QueryClient()
    client.setQueryData(messagesKey(ID), { items: [item(1)], older: null })

    receiveRealtime(client, { conversationId: ID, ...item(2) })
    receiveRealtime(client, { conversationId: ID, ...item(2) })
    receiveRealtime(client, { conversationId: '0193a1b2-0000-7000-8000-000000000009', ...item(5) })

    expect(client.getQueryData(messagesKey(ID))).toEqual({ items: [item(1), item(2)], older: null })
    expect(client.getQueryData(messagesKey('0193a1b2-0000-7000-8000-000000000009'))).toBeUndefined()
  })

  it('TRN-15 : le rattrapage lit after depuis le dernier serverSeq, page après page', async () => {
    const client = new QueryClient()
    client.setQueryData(messagesKey(ID), { items: [item(1), item(2)], older: 1 })
    const afters: (number | undefined)[] = []
    const pages: Record<number, HistoryPage> = {
      2: { items: [item(3)], next: 3 },
      3: { items: [item(4)], next: null },
    }
    const api: Pick<IMessagesApi, 'history'> = {
      history: (_id, cursor) => {
        afters.push(cursor.after)
        return Promise.resolve(pages[cursor.after ?? 0] ?? { items: [], next: null })
      },
    }

    await catchUp(client, api, ID)

    expect(afters).toEqual([2, 3])
    expect(client.getQueryData(messagesKey(ID))).toEqual({
      items: [item(1), item(2), item(3), item(4)],
      older: 1,
    })
  })
})
