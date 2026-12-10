import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const calls: string[] = []
const respond = vi.fn<() => unknown>()

vi.mock('@/shared/api', () => ({
  request: async (path: string, schema: z.ZodType) => {
    calls.push(`GET ${path}`)
    return schema.parse(await Promise.resolve(respond()))
  },
  requestNoContent: (path: string, options: { method: string }) => {
    calls.push(`${options.method} ${path}`)
    return Promise.resolve()
  },
}))

const { accountSessionsApi } = await import('./accountSessionsApi')

const AT = '2026-12-01T09:30:00Z'
const ITEM = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  current: true,
  createdAt: AT,
  lastActiveAt: AT,
  browser: 'Firefox',
  os: 'Linux',
  ip: '203.0.113.7',
}

describe('entities/account-session : adaptateur des sessions (AUTH-54)', () => {
  afterEach(() => {
    calls.length = 0
    respond.mockReset()
  })

  it('AUTH-54 : les sessions, dates lues en UTC', async () => {
    respond.mockReturnValue({
      items: [ITEM, { ...ITEM, current: false, browser: null, os: null, ip: null }],
    })

    await expect(accountSessionsApi.sessions()).resolves.toEqual([
      { ...ITEM, createdAt: new Date(AT), lastActiveAt: new Date(AT) },
      {
        ...ITEM,
        current: false,
        browser: null,
        os: null,
        ip: null,
        createdAt: new Date(AT),
        lastActiveAt: new Date(AT),
      },
    ])
    expect(calls).toEqual(['GET /api/v1/account/sessions'])
  })

  it.each([
    ['un champ inconnu', { items: [{ ...ITEM, token: 'x' }] }],
    ['un navigateur trop long', { items: [{ ...ITEM, browser: 'x'.repeat(41) }] }],
    ['un identifiant hors UUID', { items: [{ ...ITEM, id: 'abc' }] }],
    ['plus de 200 sessions', { items: Array.from({ length: 201 }, () => ITEM) }],
  ])('SEC-01 : %s est refusé', async (_, body) => {
    respond.mockReturnValue(body)

    await expect(accountSessionsApi.sessions()).rejects.toThrow()
  })

  it('AUTH-54 : révoquer une session encode son identifiant ; « les autres » part en un appel', async () => {
    await accountSessionsApi.revoke('a/b?c')
    await accountSessionsApi.revokeOthers()

    expect(calls).toEqual([
      'DELETE /api/v1/account/sessions/a%2Fb%3Fc',
      'DELETE /api/v1/account/sessions?scope=others',
    ])
  })
})
