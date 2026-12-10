import { afterEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
const fail = vi.fn<() => boolean>(() => false)

vi.mock('@/shared/api', () => ({
  requestNoContent: (path: string, options: { method: string; body: unknown }) => {
    calls.push(`${options.method} ${path} ${JSON.stringify(options.body)}`)
    return Promise.resolve()
  },
  reloadCsrf: () => {
    calls.push('reloadCsrf')
    return fail() ? Promise.reject(new Error('réseau')) : Promise.resolve()
  },
}))

const { totpLoginApi } = await import('./totpLoginApi')

describe('features/totp-login : adaptateur du second facteur', () => {
  afterEach(() => {
    calls.length = 0
    fail.mockReset()
  })

  it('AUTH-24, AUTH-60 : le code part, puis le jeton CSRF est rechargé', async () => {
    await totpLoginApi.verify('482915')

    expect(calls).toEqual(['POST /api/v1/auth/login/totp {"code":"482915"}', 'reloadCsrf'])
  })

  it('AUTH-60 : un rechargement raté du jeton ne défait pas la connexion', async () => {
    fail.mockReturnValue(true)

    await expect(totpLoginApi.verify('ABCD-EFGH-IJKL-MNOP')).resolves.toBeUndefined()
  })
})
