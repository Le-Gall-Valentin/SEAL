import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { ClockProvider } from '@/shared/lib'
import {
  clearTyping,
  MAX_TYPISTS,
  recordTyping,
  TYPING_SHOWN_MS,
  typistsAt,
  useTypists,
  withoutTypist,
  withTypist,
} from './typing'

const NOW = Date.parse('2026-12-11T10:00:00Z')
const CONVERSATION = '0192f7a1-0000-7000-8000-0000000000c1'

describe('entities/conversation : qui écrit (CNV-09, ADR 0056 décision 7)', () => {
  it('CNV-09 : une trame montre son auteur 6 secondes, prolongées par la suivante', () => {
    const once = withTypist([], 'u1', NOW)
    expect(typistsAt(once, NOW + TYPING_SHOWN_MS - 1)).toEqual(['u1'])
    expect(typistsAt(once, NOW + TYPING_SHOWN_MS)).toEqual([])
    const again = withTypist(once, 'u1', NOW + 4_000)
    expect(again).toHaveLength(1)
    expect(typistsAt(again, NOW + TYPING_SHOWN_MS + 1)).toEqual(['u1'])
  })

  it('CNV-09 : trois au plus, les plus récents, dans l’ordre de leur première trame', () => {
    let list = withTypist([], 'u1', NOW)
    list = withTypist(list, 'u2', NOW + 1)
    list = withTypist(list, 'u3', NOW + 2)
    list = withTypist(list, 'u4', NOW + 3)
    expect(MAX_TYPISTS).toBe(3)
    expect(typistsAt(list, NOW + 10)).toEqual(['u2', 'u3', 'u4'])
    expect(typistsAt(withTypist(list, 'u2', NOW + 20), NOW + 30)).toEqual(['u2', 'u3', 'u4'])
  })

  it('CNV-09 : un message de l’auteur efface sa bulle, et elle seule', () => {
    const list = withTypist(withTypist([], 'u1', NOW), 'u2', NOW)
    expect(typistsAt(withoutTypist(list, 'u1'), NOW)).toEqual(['u2'])
    expect(withoutTypist(list, 'u9')).toBe(list)
  })

  it('CNV-09 : le hook suit les trames rangées et efface la bulle à l’échéance', async () => {
    const client = new QueryClient()
    const clock = { now: () => NOW }
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ClockProvider clock={clock}>{children}</ClockProvider>
      </QueryClientProvider>
    )
    const { result, act } = await renderHook(() => useTypists(CONVERSATION), { wrapper })
    expect(result.current).toEqual([])

    await act(() => {
      recordTyping(client, CONVERSATION.toUpperCase(), 'u1', clock.now())
    })
    expect(result.current).toEqual(['u1'])

    await act(() => {
      clearTyping(client, CONVERSATION, 'u1')
    })
    expect(result.current).toEqual([])

    await act(() => {
      recordTyping(client, CONVERSATION, 'u2', Date.now() - TYPING_SHOWN_MS + 150)
      clock.now = () => Date.now()
    })
    await expect.poll(() => result.current, { timeout: 2_000 }).toEqual([])
  })
})
