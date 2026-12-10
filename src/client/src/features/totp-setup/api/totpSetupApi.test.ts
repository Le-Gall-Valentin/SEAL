import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const calls: string[] = []
const respond = vi.fn<() => unknown>()
const fail = vi.fn<() => boolean>(() => false)

vi.mock('@/shared/api', () => ({
  request: async (path: string, schema: z.ZodType, options: { method: string; body?: unknown }) => {
    calls.push(`${options.method} ${path} ${JSON.stringify(options.body ?? null)}`)
    return schema.parse(await Promise.resolve(respond()))
  },
  requestNoContent: (path: string, options: { method: string; body?: unknown }) => {
    calls.push(`${options.method} ${path} ${JSON.stringify(options.body ?? null)}`)
    return Promise.resolve()
  },
  reloadCsrf: () => {
    calls.push('reloadCsrf')
    return fail() ? Promise.reject(new Error('réseau')) : Promise.resolve()
  },
}))

const { totpSetupApi } = await import('./totpSetupApi')

const SECRET = 'KQ7MX3PA2LVDR6WNT5HEY4JCZB2SGU7F'
const URI = `otpauth://totp/SEAL:valentin?secret=${SECRET}&issuer=SEAL&algorithm=SHA1&digits=6&period=30`
const CODES = [
  '7KQ2-MZTD-4XPA-H3RV',
  'C4FH-XJQW-3BTY-YPKN',
  'ZD6L-2MRA-7QXE-5WFB',
  'T3VN-QHKC-6YPD-4JMS',
  'E5RG-2WZT-RLQA-7NHX',
  'PSJB-4VEK-3ZTM-6RCD',
  'H2NW-7QFS-5KYA-NLTE',
  'M6XD-3TPJ-SRWB-2GVN',
  'BUKE-5HLR-4ZQC-7TMA',
  'W4TF-6NDY-2JXP-GKRS',
]

describe('features/totp-setup : adaptateur du TOTP', () => {
  afterEach(() => {
    calls.length = 0
    respond.mockReset()
    fail.mockReset()
  })

  it('AUTH-40 : le setup rend le secret de 32 caractères et l’URI otpauth de SEAL', async () => {
    respond.mockReturnValue({ secret: SECRET, uri: URI })

    await expect(totpSetupApi.setup()).resolves.toEqual({ secret: SECRET, uri: URI })
    expect(calls).toEqual(['POST /api/v1/account/totp/setup null'])
  })

  it.each([
    ['un secret trop court', { secret: SECRET.slice(1), uri: URI }],
    ['un secret hors base32', { secret: `${SECRET.slice(1)}1`, uri: URI }],
    ['une URI d’un autre émetteur', { secret: SECRET, uri: 'otpauth://totp/Autre:valentin' }],
    ['une URI trop longue', { secret: SECRET, uri: `${URI}&${'x'.repeat(512)}` }],
  ])('SEC-01 : %s est refusé', async (_, body) => {
    respond.mockReturnValue(body)

    await expect(totpSetupApi.setup()).rejects.toThrow()
  })

  it('AUTH-43, AUTH-23 : l’activation rend les 10 codes, puis recharge le jeton CSRF', async () => {
    respond.mockReturnValue({ recoveryCodes: CODES })

    await expect(totpSetupApi.enable('482915')).resolves.toEqual(CODES)
    expect(calls).toEqual(['POST /api/v1/account/totp/enable {"code":"482915"}', 'reloadCsrf'])
  })

  it('AUTH-23 : un rechargement raté du jeton ne défait pas l’activation', async () => {
    respond.mockReturnValue({ recoveryCodes: CODES })
    fail.mockReturnValue(true)

    await expect(totpSetupApi.enable('482915')).resolves.toEqual(CODES)
  })

  it.each([
    ['9 codes', CODES.slice(1)],
    ['11 codes', [...CODES, CODES[0]]],
    ['un code mal formé', [...CODES.slice(1), '7kq2-m9td-4xpa-h3rv']],
  ])('SEC-01, AUTH-43 : %s sont refusés', async (_, recoveryCodes) => {
    respond.mockReturnValue({ recoveryCodes })

    await expect(totpSetupApi.regenerateRecoveryCodes()).rejects.toThrow()
  })

  it('AUTH-43 : la régénération rend les 10 nouveaux codes', async () => {
    respond.mockReturnValue({ recoveryCodes: CODES })

    await expect(totpSetupApi.regenerateRecoveryCodes()).resolves.toEqual(CODES)
    expect(calls).toEqual(['POST /api/v1/account/totp/recovery-codes null'])
  })

  it('AUTH-44 : la désactivation porte le code', async () => {
    await totpSetupApi.disable('7KQ2-M9TD-4XPA-H3RV')

    expect(calls).toEqual(['POST /api/v1/account/totp/disable {"code":"7KQ2-M9TD-4XPA-H3RV"}'])
  })
})
