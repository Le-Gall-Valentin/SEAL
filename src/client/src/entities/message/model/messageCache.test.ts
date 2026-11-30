import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { HistoryPage, IMessagesApi, StoredEnvelope } from '../api/IMessagesApi'
import { catchUp, mergeEnvelopes, messagesKey, receiveRealtime, takeBuffered } from './messageCache'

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

  it('TRN-15 : le rattrapage part de la fin contiguë du cache, pas d’un msg.new reçu après la coupure', async () => {
    const client = new QueryClient()
    client.setQueryData(messagesKey(ID), { items: [item(9), item(10), item(15)], older: null })
    const afters: (number | undefined)[] = []

    await catchUp(
      client,
      {
        history: (_id, cursor) => {
          afters.push(cursor.after)
          return Promise.resolve({ items: [], next: null })
        },
      },
      ID,
    )

    expect(afters).toEqual([10])
  })

  it('A10 : un curseur qui n’avance pas arrête le rattrapage', async () => {
    const client = new QueryClient()
    client.setQueryData(messagesKey(ID), { items: [item(1)], older: null })
    let calls = 0

    await catchUp(
      client,
      {
        history: () => {
          calls += 1
          return Promise.resolve({ items: [], next: 1 })
        },
      },
      ID,
    )

    expect(calls).toBe(1)
  })

  it('TRN-15 : un msg.new reçu pendant le premier chargement est gardé, puis repris par la page lue', () => {
    const client = new QueryClient()
    void client
      .query({ queryKey: messagesKey(ID), queryFn: () => new Promise<never>(() => undefined) })
      .catch(() => undefined)

    receiveRealtime(client, { conversationId: ID, ...item(7) })

    expect(takeBuffered(client, ID)).toEqual([item(7)])
    expect(takeBuffered(client, ID)).toEqual([])
  })
})
