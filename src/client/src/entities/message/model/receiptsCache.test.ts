import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { IMessagesApi, ReceiptView } from '../api/IMessagesApi'
import { readReceipts, receiptsKey, receiveRelayedReceipts } from './receiptsCache'

const MESSAGE = '0193a1b2-0000-7000-8000-000000000009'
const RELAYED = {
  kind: 2,
  messageId: MESSAGE,
  conversationId: '0193a1b2-0000-7000-8000-000000000003',
  recipientId: '0192f7a1-ffff-7000-8000-00000000a11c',
  recipientCertSerial: 'A'.repeat(22),
  payloadHash: 'A'.repeat(43),
  at: '2026-12-02T10:00:00Z',
  signature: 'A'.repeat(86),
}

describe('entities/message : accusés relayés (NR-05, receipt.new)', () => {
  it('NR-05 : un accusé relayé s’ajoute à ceux déjà lus du message, une fois par destinataire et par type', () => {
    const client = new QueryClient()
    client.setQueryData<readonly ReceiptView[]>(receiptsKey(MESSAGE), [])

    receiveRelayedReceipts(client, [RELAYED, RELAYED])

    expect(client.getQueryData(receiptsKey(MESSAGE))).toEqual([
      { ...RELAYED, at: Date.parse(RELAYED.at) },
    ])
  })

  it('NR-05, SEC-01 : un accusé relayé hors schéma est écarté ; un message dont les accusés n’ont pas été lus est ignoré', () => {
    const client = new QueryClient()
    client.setQueryData<readonly ReceiptView[]>(receiptsKey(MESSAGE), [])

    receiveRelayedReceipts(client, [{ ...RELAYED, kind: 3 }])
    receiveRelayedReceipts(client, [
      { ...RELAYED, messageId: '0193a1b2-0000-7000-8000-00000000000a' },
    ])

    expect(client.getQueryData(receiptsKey(MESSAGE))).toEqual([])
    expect(client.getQueryData(receiptsKey('0193a1b2-0000-7000-8000-00000000000a'))).toBeUndefined()
  })

  it('NR-05, TRN-15 : un accusé relayé pendant la première lecture des accusés s’ajoute à ce qu’elle rend', async () => {
    const client = new QueryClient()
    let answer: (items: readonly ReceiptView[]) => void = () => undefined
    const api = {
      receipts: () =>
        new Promise<readonly ReceiptView[]>((resolve) => {
          answer = resolve
        }),
    } as unknown as IMessagesApi
    const reading = client.query({
      queryKey: receiptsKey(MESSAGE),
      queryFn: ({ signal }) => readReceipts(client, api, MESSAGE, signal),
    })
    await Promise.resolve()

    receiveRelayedReceipts(client, [RELAYED])
    answer([])

    expect(await reading).toEqual([{ ...RELAYED, at: Date.parse(RELAYED.at) }])
  })

  it('NR-05 : un accusé relayé et aussi rendu par la lecture ne compte qu’une fois', async () => {
    const client = new QueryClient()
    const read = { ...RELAYED, at: Date.parse(RELAYED.at) } as ReceiptView
    let answer: (items: readonly ReceiptView[]) => void = () => undefined
    const api = {
      receipts: () =>
        new Promise<readonly ReceiptView[]>((resolve) => {
          answer = resolve
        }),
    } as unknown as IMessagesApi
    const reading = client.query({
      queryKey: receiptsKey(MESSAGE),
      queryFn: ({ signal }) => readReceipts(client, api, MESSAGE, signal),
    })
    await Promise.resolve()

    receiveRelayedReceipts(client, [RELAYED])
    answer([read])

    expect(await reading).toEqual([read])
  })
})
