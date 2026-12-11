import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { OfflineQueueProvider, useOfflineQueue } from './offlineQueueStore'
import { useQueuedIn, useRestoredDraft } from './useQueuedIn'

const A = '0193a1b2-0000-7000-8000-0000000000aa'
const B = '0193a1b2-0000-7000-8000-0000000000bb'

const wrapper = ({ children }: { children: ReactNode }) => (
  <OfflineQueueProvider connection="cut">{children}</OfflineQueueProvider>
)

describe('features/send-message : la file vue d’une conversation (MSG-10, ADR 0056 décision 27)', () => {
  it('ADR 0056 (décision 27) : le refus le plus ancien de la conversation est à reprendre ; repris, il quitte la file', async () => {
    const { result, act } = await renderHook(
      () => ({ queue: useOfflineQueue(), shown: useQueuedIn(A), draft: useRestoredDraft(A) }),
      { wrapper },
    )
    await act(() => {
      result.current.queue.enqueue(A, 'Un')
      result.current.queue.enqueue(B, 'Ailleurs')
      result.current.queue.enqueue(A, 'Deux')
    })
    expect(result.current.draft.restore).toBeUndefined()
    const [first, , second] = result.current.queue.items
    await act(() => {
      result.current.queue.fail(second?.localId ?? '', { ok: false, reason: 'not_friends' })
      result.current.queue.fail(first?.localId ?? '', { ok: false, reason: 'not_friends' })
    })
    expect(result.current.draft.restore?.body).toBe('Un')
    expect(result.current.shown.map((item) => item.body)).toEqual(['Un', 'Deux'])

    await act(() => {
      result.current.draft.onRestored(first?.localId ?? '')
    })
    expect(result.current.draft.restore?.body).toBe('Deux')
    expect(result.current.shown.map((item) => item.body)).toEqual(['Deux'])
  })
})
