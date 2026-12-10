import { afterEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []

vi.mock('@/shared/api', () => ({
  requestNoContent: (path: string, options: { method: string }) => {
    calls.push(`${options.method} ${path}`)
    return Promise.resolve()
  },
}))

const { linkIdentityApi } = await import('./linkIdentityApi')

describe('features/link-identity : adaptateur des comptes liés (ACC-04)', () => {
  afterEach(() => {
    calls.length = 0
  })

  it('ACC-04 : « Lier » prépare le départ, « Délier » retire l’identité', async () => {
    await linkIdentityApi.startLink('github')
    await linkIdentityApi.unlink('microsoft')

    expect(calls).toEqual([
      'POST /api/v1/account/identities/github/link',
      'DELETE /api/v1/account/identities/microsoft',
    ])
  })
})
