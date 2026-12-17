import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const calls: string[] = []
const respond = vi.fn<() => unknown>()

vi.mock('@/shared/api', async (original) => ({
  ...(await original<typeof import('@/shared/api')>()),
  request: async (path: string, schema: z.ZodType) => {
    calls.push(`GET ${path}`)
    return schema.parse(await Promise.resolve(respond()))
  },
}))

const { securityEventsApi } = await import('./securityEventsApi')

const ID = '0193a1b2-0000-7000-8000-000000000001'
const ITEM = {
  id: ID,
  type: 'LOGIN_FAILED',
  occurredAt: '2026-12-17T19:05:00Z',
  ipPrefix: '132.212.18.x',
  browser: 'Firefox',
  os: 'Windows',
  detail: 'password',
}

describe('entities/security-event : adaptateur du journal (ACC-08)', () => {
  afterEach(() => {
    calls.length = 0
    respond.mockReset()
  })

  it('ACC-08 : 20 événements, puis la suite par le curseur before', async () => {
    respond.mockReturnValue({ items: [ITEM], next: ID })
    const first = await securityEventsApi.page(null)
    await securityEventsApi.page(ID)

    expect(calls).toEqual([
      'GET /api/v1/account/security-events?limit=20',
      `GET /api/v1/account/security-events?limit=20&before=${ID}`,
    ])
    expect(first.next).toBe(ID)
    expect(first.items[0]?.occurredAt.toISOString()).toBe('2026-12-17T19:05:00.000Z')
  })

  it('SEC-01 : un type inconnu, un champ en trop ou un détail trop long refusent la page', async () => {
    for (const item of [
      { ...ITEM, type: 'SUBKEY_PUBLISHED' },
      { ...ITEM, userAgent: 'Mozilla/5.0' },
      { ...ITEM, detail: 'x'.repeat(65) },
    ]) {
      respond.mockReturnValue({ items: [item], next: null })
      await expect(securityEventsApi.page(null)).rejects.toThrow()
    }
  })
})
