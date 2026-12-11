import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const calls: { readonly path: string; readonly method: string; readonly body?: unknown }[] = []
const respond = vi.fn<() => unknown>()

vi.mock('@/shared/api', () => ({
  request: async (
    path: string,
    schema: z.ZodType,
    options: { method?: string; body?: unknown } = {},
  ) => {
    calls.push({ path, method: options.method ?? 'GET', body: options.body })
    return schema.parse(await Promise.resolve(respond()))
  },
}))

const { privacyApi } = await import('./privacyApi')

const CLOSED = { invitationPolicy: 'NOBODY', readReceipts: false, typingIndicators: true } as const

describe('entities/preferences : adaptateur de la confidentialité (ACC-06, ADR 0056)', () => {
  afterEach(() => {
    calls.length = 0
    respond.mockReset()
  })

  it('ACC-06 : GET puis PUT de l’objet entier', async () => {
    respond.mockReturnValue(CLOSED)

    await expect(privacyApi.privacy()).resolves.toEqual(CLOSED)
    await expect(privacyApi.save(CLOSED)).resolves.toEqual(CLOSED)
    expect(calls).toEqual([
      { path: '/api/v1/account/privacy', method: 'GET', body: undefined },
      { path: '/api/v1/account/privacy', method: 'PUT', body: CLOSED },
    ])
  })

  it.each([
    ['une politique inconnue', { ...CLOSED, invitationPolicy: 'FRIENDS' }],
    ['un champ inconnu', { ...CLOSED, lastSeen: true }],
    ['un champ manquant', { invitationPolicy: 'EVERYONE', readReceipts: true }],
  ])('SEC-01 : une réponse avec %s est refusée', async (_, body) => {
    respond.mockReturnValue(body)

    await expect(privacyApi.privacy()).rejects.toThrow()
  })
})
