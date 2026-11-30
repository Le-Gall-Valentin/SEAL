import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { ClockProvider } from '@/shared/lib'
import type { Conversation } from '../api/IConversationsApi'
import { ReadPointerApiProvider } from './readPointerPort'
import { CONVERSATIONS_KEY } from './useConversations'
import { type ReadTarget, useReadPointer } from './useReadPointer'

const ID = '0193a1b2-0000-7000-8000-000000000001'

function setup(failures = 0) {
  const client = new QueryClient()
  const calls: [string, number][] = []
  let left = failures
  const clock = {
    shift: 0,
    now() {
      return Date.now() + this.shift
    },
  }
  const markRead = vi.fn((id: string, upTo: number) => {
    calls.push([id, upTo])
    if (left > 0) {
      left -= 1
      return Promise.reject(new Error('réseau'))
    }
    return Promise.resolve()
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ClockProvider clock={clock}>
        <ReadPointerApiProvider api={{ markRead }}>{children}</ReadPointerApiProvider>
      </ClockProvider>
    </QueryClientProvider>
  )
  return { client, calls, clock, wrapper }
}

const target = (unreadCount: number, lastSeq = 9): ReadTarget => ({
  id: ID,
  unreadCount,
  lastEnvelope: { serverSeq: lastSeq },
})

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('entities/conversation : pointeur de lecture (CNV-08 en P0, ADR 0048 décision 5, AUTH-52)', () => {
  it('CNV-08 : conversation ouverte, action récente, non-lus → POST /read au dernier message jugé ; les non-lus passent à 0', async () => {
    const { client, calls, wrapper } = setup()
    client.setQueryData(CONVERSATIONS_KEY, [
      { id: ID, unreadCount: 2, lastEnvelope: { serverSeq: 9 } },
    ])

    await renderHook(
      () => {
        useReadPointer(target(2), 9)
      },
      { wrapper },
    )

    await expect.poll(() => calls).toEqual([[ID, 9]])
    await expect
      .poll(() => client.getQueryData<Conversation[]>(CONVERSATIONS_KEY)?.[0]?.unreadCount)
      .toBe(0)
  })

  it('CNV-08 : rien sans non-lus, ni sans message jugé', async () => {
    const { calls, wrapper } = setup()

    await renderHook(
      (props?: { unread: number; upTo: number | null }) => {
        useReadPointer(target(props?.unread ?? 0), props?.upTo ?? null)
      },
      { wrapper, initialProps: { unread: 0, upTo: 9 } },
    )
    await wait(400)

    expect(calls).toEqual([])
  })

  it('ADR 0048 (décision 5) : au plus une écriture par seconde, la dernière position gagne, jamais en arrière', async () => {
    const { calls, wrapper } = setup()
    const { rerender } = await renderHook(
      (props?: { upTo: number }) => {
        useReadPointer(target(3, 12), props?.upTo ?? 9)
      },
      { wrapper, initialProps: { upTo: 9 } },
    )
    await expect.poll(() => calls).toEqual([[ID, 9]])

    await rerender({ upTo: 10 })
    await rerender({ upTo: 12 })
    await rerender({ upTo: 8 })
    await wait(500)
    expect(calls).toEqual([[ID, 9]])

    await expect
      .poll(() => calls, { timeout: 2_000 })
      .toEqual([
        [ID, 9],
        [ID, 12],
      ])
  })

  it('AUTH-52 : sans action depuis une minute, aucun POST /read avant la prochaine action', async () => {
    const { calls, clock, wrapper } = setup()
    const { rerender } = await renderHook(
      (props?: { unread: number }) => {
        useReadPointer(target(props?.unread ?? 0), 9)
      },
      { wrapper, initialProps: { unread: 0 } },
    )
    clock.shift = 61_000

    await rerender({ unread: 1 })
    await wait(400)
    expect(calls).toEqual([])

    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => calls).toEqual([[ID, 9]])
  })

  it('A10 : une écriture en échec se retente, au plus trois fois, une par seconde', async () => {
    const { calls, wrapper } = setup(5)

    await renderHook(
      () => {
        useReadPointer(target(2), 9)
      },
      { wrapper },
    )

    await expect.poll(() => calls.length, { timeout: 5_000 }).toBe(4)
    await wait(1_500)
    expect(calls).toHaveLength(4)
  })
})
