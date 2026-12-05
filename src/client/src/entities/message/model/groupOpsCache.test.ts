import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { ServedGroupOp } from '@/shared/crypto'
import type { IMessagesApi } from '../api/IMessagesApi'
import { groupOpsKey, readGroupOps, receiveGroupOp } from './groupOpsCache'

const GROUP = '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9'

function op(seq: number): ServedGroupOp {
  return {
    conversationId: GROUP,
    seq,
    actorId: '0192f7a1-ffff-7000-8000-00000000a11c',
    type: 4,
    prevHash: 'A'.repeat(43),
    actorCertSerial: 'A'.repeat(22),
    targets: [],
    name: '',
    at: 1_794_010_200_000,
    signature: 'A'.repeat(86),
  }
}

function wire(served: ServedGroupOp) {
  return { ...served, at: new Date(served.at).toISOString() }
}

function api(pages: Map<number, { items: ServedGroupOp[]; next: number | null }>) {
  const groupOps = vi.fn((_id: string, after: number) =>
    Promise.resolve(pages.get(after) ?? { items: [], next: null }),
  )
  return { groupOps } as unknown as IMessagesApi & { groupOps: typeof groupOps }
}

describe('entities/message : journal d’un groupe en cache (GRP-12, TRN-15)', () => {
  it('GRP-12 : la première lecture suit les pages jusqu’au bout ; la suivante ne lit qu’après le dernier seq', async () => {
    const client = new QueryClient()
    const source = api(
      new Map([
        [0, { items: [op(1), op(2)], next: 2 }],
        [2, { items: [op(3)], next: null }],
      ]),
    )

    const first = await readGroupOps(client, source, GROUP, new AbortController().signal)
    client.setQueryData(groupOpsKey(GROUP), first)
    await readGroupOps(client, source, GROUP, new AbortController().signal)

    expect(first.map((served) => served.seq)).toEqual([1, 2, 3])
    expect(source.groupOps.mock.calls.map((call) => call[1])).toEqual([0, 2, 3])
  })

  it('A10, ADR 0053 décision 8 : un curseur qui n’avance pas arrête la lecture au lieu de la faire boucler', async () => {
    const client = new QueryClient()
    const source = api(new Map([[0, { items: [op(1)], next: 0 }]]))

    await expect(
      readGroupOps(client, source, GROUP, new AbortController().signal),
    ).rejects.toThrow()
    expect(source.groupOps.mock.calls).toHaveLength(1)
  })

  it('A10, ADR 0053 décision 8 : 200 pages au plus, même quand le curseur avance', async () => {
    const client = new QueryClient()
    const calls: number[] = []
    const endless = {
      groupOps: (_id: string, after: number) => {
        calls.push(after)
        return Promise.resolve({ items: [], next: after + 1 })
      },
    } as unknown as IMessagesApi

    await expect(
      readGroupOps(client, endless, GROUP, new AbortController().signal),
    ).rejects.toThrow()
    expect(calls).toHaveLength(200)
  })

  it('GRP-10 : group.op à la suite s’ajoute ; un doublon est ignoré ; un trou rend le journal à relire', () => {
    const client = new QueryClient()
    client.setQueryData(groupOpsKey(GROUP), [op(1)])

    receiveGroupOp(client, wire(op(2)))
    receiveGroupOp(client, wire(op(2)))
    expect(client.getQueryData<ServedGroupOp[]>(groupOpsKey(GROUP))?.map((s) => s.seq)).toEqual([
      1, 2,
    ])

    receiveGroupOp(client, wire(op(4)))
    expect(client.getQueryState(groupOpsKey(GROUP))?.isInvalidated).toBe(true)
  })

  it('SEC-01 : une trame group.op hors schéma est écartée', () => {
    const client = new QueryClient()
    client.setQueryData(groupOpsKey(GROUP), [op(1)])

    expect(receiveGroupOp(client, { ...wire(op(2)), seq: 0 })).toBeNull()
    expect(client.getQueryData<ServedGroupOp[]>(groupOpsKey(GROUP))).toHaveLength(1)
  })

  it('TRN-15 : une opération relayée pendant la première lecture y est fusionnée', async () => {
    const client = new QueryClient()
    let release: () => void = () => undefined
    const groupOps = vi.fn(
      () =>
        new Promise<{ items: ServedGroupOp[]; next: null }>((resolve) => {
          release = () => {
            resolve({ items: [op(1)], next: null })
          }
        }),
    )
    const reading = client.query({
      queryKey: groupOpsKey(GROUP),
      queryFn: ({ signal }) =>
        readGroupOps(client, { groupOps } as unknown as IMessagesApi, GROUP, signal),
    })
    await Promise.resolve()

    receiveGroupOp(client, wire(op(2)))
    release()

    expect((await reading).map((served) => served.seq)).toEqual([1, 2])
  })
})
