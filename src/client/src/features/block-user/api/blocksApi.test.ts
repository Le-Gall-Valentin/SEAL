import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const calls: { readonly path: string; readonly method: string; readonly body?: unknown }[] = []
const respond = vi.fn<() => unknown>()

vi.mock('@/shared/api', () => ({
  request: async (path: string, schema: z.ZodType, options: { method?: string } = {}) => {
    calls.push({ path, method: options.method ?? 'GET' })
    return schema.parse(await Promise.resolve(respond()))
  },
  requestNoContent: (path: string, options: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, method: options.method ?? 'GET', body: options.body })
    return Promise.resolve()
  },
}))

const { blocksApi } = await import('./blocksApi')

const CAMILLE = '0192f7a1-0000-7000-8000-00000000000c'

describe('features/block-user : adaptateur des blocages (FRD-12, ADR 0056)', () => {
  afterEach(() => {
    calls.length = 0
    respond.mockReset()
  })

  it('FRD-12 : POST pour bloquer, DELETE pour débloquer', async () => {
    await blocksApi.block(CAMILLE)
    await blocksApi.unblock(CAMILLE)

    expect(calls).toEqual([
      { path: '/api/v1/account/blocks', method: 'POST', body: { userId: CAMILLE } },
      { path: `/api/v1/account/blocks/${CAMILLE}`, method: 'DELETE', body: undefined },
    ])
  })

  it('FRD-12 : la liste, dates lues', async () => {
    respond.mockReturnValue([
      { userId: CAMILLE, username: 'camille', blockedAt: '2026-12-03T10:00:00Z' },
    ])

    await expect(blocksApi.blocked()).resolves.toEqual([
      { userId: CAMILLE, username: 'camille', blockedAt: new Date('2026-12-03T10:00:00Z') },
    ])
  })

  it.each([
    [
      'un identifiant mal formé',
      [{ userId: CAMILLE, username: 'Camille!', blockedAt: '2026-12-03T10:00:00Z' }],
    ],
    [
      'un champ inconnu',
      [{ userId: CAMILLE, username: 'camille', blockedAt: '2026-12-03T10:00:00Z', email: 'x' }],
    ],
  ])('SEC-01 : une liste avec %s est refusée', async (_, body) => {
    respond.mockReturnValue(body)

    await expect(blocksApi.blocked()).rejects.toThrow()
  })
})
