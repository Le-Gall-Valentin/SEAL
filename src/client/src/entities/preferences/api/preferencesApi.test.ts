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

const { preferencesApi } = await import('./preferencesApi')

const DARK = {
  theme: 'dark',
  language: 'en',
  textSize: 'large',
  density: 'compact',
  sendWith: 'ctrlEnter',
  timeFormat: 'h12',
  notifications: { desktop: true, sound: false, preview: true },
  lockAfterMinutes: 5,
} as const

describe('entities/preferences : adaptateur des préférences (ACC-05, ADR 0056)', () => {
  afterEach(() => {
    calls.length = 0
    respond.mockReset()
  })

  it('ACC-05 : GET rend l’objet complet', async () => {
    respond.mockReturnValue(DARK)

    await expect(preferencesApi.preferences()).resolves.toEqual(DARK)
    expect(calls).toEqual([{ path: '/api/v1/account/preferences', method: 'GET', body: undefined }])
  })

  it('ACC-05 : PUT envoie l’objet entier et rend la réponse', async () => {
    respond.mockReturnValue(DARK)

    await expect(preferencesApi.save(DARK)).resolves.toEqual(DARK)
    expect(calls).toEqual([{ path: '/api/v1/account/preferences', method: 'PUT', body: DARK }])
  })

  it.each([
    ['un champ inconnu', { ...DARK, font: 'x' }],
    ['un thème hors liste', { ...DARK, theme: 'rose' }],
    ['un délai hors liste', { ...DARK, lockAfterMinutes: 10 }],
    ['une notification manquante', { ...DARK, notifications: { desktop: true, sound: true } }],
  ])('SEC-01 : une réponse avec %s est refusée', async (_, body) => {
    respond.mockReturnValue(body)

    await expect(preferencesApi.preferences()).rejects.toThrow()
  })
})
