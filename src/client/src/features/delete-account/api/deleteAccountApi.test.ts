import { afterEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
const pages = vi.fn<(after: string | null) => unknown>()

vi.mock('@/shared/api', () => ({
  requestNoContent: (path: string, options: { method: string; body: unknown }) => {
    calls.push(`${options.method} ${path} ${JSON.stringify(options.body)}`)
    return Promise.resolve()
  },
}))
vi.mock('@/entities/conversation', () => ({
  conversationsApi: { list: (after: string | null) => Promise.resolve(pages(after)) },
}))

const { deleteAccountApi } = await import('./deleteAccountApi')

const ME = '0193a1b2-0000-7000-8000-0000000000AA'
const OTHER = '0193a1b2-0000-7000-8000-0000000000BB'

describe('features/delete-account : adaptateur de la suppression (ACC-07)', () => {
  afterEach(() => {
    calls.length = 0
    pages.mockReset()
  })

  it('ACC-07 : la suppression porte l’identifiant saisi', async () => {
    await deleteAccountApi.deleteAccount('valentin')

    expect(calls).toEqual(['DELETE /api/v1/account {"username":"valentin"}'])
  })

  it('ACC-07 : les conversations sont lues sur toutes les pages', async () => {
    pages.mockImplementation((after) =>
      after === null
        ? {
            items: [
              { id: 'g1', type: 'GROUP', members: [{ userId: ME.toLowerCase() }] },
              { id: 'd1', type: 'DIRECT', members: [{ userId: ME }] },
            ],
            next: 'p2',
          }
        : {
            items: [
              { id: 'g2', type: 'GROUP', members: [{ userId: OTHER }] },
              { id: 'g3', type: 'GROUP', members: [{ userId: OTHER }, { userId: ME }] },
            ],
            next: null,
          },
    )

    await expect(deleteAccountApi.conversations()).resolves.toHaveLength(4)
    expect(pages.mock.calls).toEqual([[null], ['p2']])
  })
})
