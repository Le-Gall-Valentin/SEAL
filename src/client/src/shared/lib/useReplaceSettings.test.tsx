import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useReplaceSettings } from './useReplaceSettings'

type Settings = { a: boolean; b: boolean }
const KEY = ['account', 'privacy'] as const

function wrapperOf(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

describe('ACC-05, ACC-06 : réglages remplacés en entier (ADR 0056, décision 3)', () => {
  it('ACC-06, NR-04 : sans valeur lue, un choix n’enregistre rien (aucun défaut ne remplace le réglage du compte)', async () => {
    const client = new QueryClient()
    const save = vi.fn((next: Settings) => Promise.resolve(next))
    const { result } = await renderHook(() => useReplaceSettings<Settings>(KEY, undefined, save), {
      wrapper: wrapperOf(client),
    })

    result.current.change({ a: true })

    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(save).not.toHaveBeenCalled()
    expect(client.getQueryData(KEY)).toBeUndefined()
  })

  it('ACC-06 : une relecture partie avant un enregistrement réussi ne remet pas l’ancienne valeur', async () => {
    let server: Settings = { a: false, b: false }
    const pendingRead: { release: (() => void) | null } = { release: null }
    let reads = 0
    let saves = 0
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { result } = await renderHook(
      () => {
        const query = useQuery({
          queryKey: KEY,
          queryFn: () => {
            reads += 1
            const snapshot = { ...server }
            if (reads === 1) {
              return Promise.resolve(snapshot)
            }
            // La relecture lit la base avant l'enregistrement suivant, mais répond après lui.
            return new Promise<Settings>((resolve) => {
              pendingRead.release = () => {
                resolve(snapshot)
              }
            })
          },
        })
        const settings = useReplaceSettings<Settings>(KEY, query.data, (next) => {
          saves += 1
          if (saves === 1) {
            return Promise.reject(new Error('réseau'))
          }
          server = next
          return Promise.resolve(next)
        })
        return { current: query.data, ...settings }
      },
      { wrapper: wrapperOf(client) },
    )
    await expect.poll(() => result.current.current).toEqual({ a: false, b: false })

    result.current.change({ a: true })
    await expect.poll(() => reads).toBe(2)
    result.current.change({ b: true })
    await expect.poll(() => server.b).toBe(true)
    pendingRead.release?.()
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(result.current.current?.b).toBe(true)
  })

  it('ACC-05, ADR 0056 (décision 20) : un enregistrement réussi est annoncé aux autres onglets', async () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { a: false, b: false })
    const listener = new BroadcastChannel('seal-settings')
    const keys: unknown[] = []
    listener.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data
      keys.push(typeof data === 'object' && data !== null && 'key' in data ? data.key : null)
    }
    const { result } = await renderHook(
      () =>
        useReplaceSettings<Settings>(KEY, { a: false, b: false }, (next) => Promise.resolve(next)),
      { wrapper: wrapperOf(client) },
    )

    result.current.change({ a: true })

    await expect.poll(() => keys).toEqual([['account', 'privacy']])
    listener.close()
  })
})
