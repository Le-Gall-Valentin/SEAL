import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/lib'
import { sessionApi } from './sessionApi'

const PENDING = {
  id: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin',
  displayName: 'Valentin',
  email: 'valentin@exemple.ca',
  status: 'PENDING_EMAIL',
  factors: ['PASSWORD'],
  verification: { codeExpiresAt: '2026-11-13T20:10:00Z', resendsRemaining: 2 },
  totpEnabled: false,
  recoveryCodesLeft: 0,
}

function respond(status: number, body: unknown) {
  // Signature de fetch telle que shared/api l'appelle : adresse en texte, puis options.
  const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(
      new Response(body === null ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('entities/session : adaptateur de GET /api/v1/auth/me', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('AUTH-16 : un compte en attente donne son état et sa vérification, dates lues en UTC', async () => {
    const fetchMock = respond(200, PENDING)

    const account = await sessionApi.me()

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/auth/me')
    expect(account).toEqual({
      id: PENDING.id,
      username: 'valentin',
      displayName: 'Valentin',
      email: 'valentin@exemple.ca',
      status: 'PENDING_EMAIL',
      verification: { codeExpiresAt: new Date('2026-11-13T20:10:00Z'), resendsRemaining: 2 },
      totpEnabled: false,
      recoveryCodesLeft: 0,
    })
  })

  it('AUTH-43, ADR 0055 (décision 14) : recoveryCodesLeft est lu, de 0 à 10 ; hors bornes ou absent, la réponse est refusée', async () => {
    respond(200, { ...PENDING, totpEnabled: true, recoveryCodesLeft: 7 })
    expect((await sessionApi.me())?.recoveryCodesLeft).toBe(7)

    for (const recoveryCodesLeft of [-1, 11, 2.5, '7', undefined]) {
      respond(200, { ...PENDING, totpEnabled: true, recoveryCodesLeft })
      await expect(sessionApi.me()).rejects.toThrow()
    }
  })

  it('AUTH-40, ADR 0055 : totpEnabled est lu ; absent ou mal typé, la réponse est refusée', async () => {
    respond(200, { ...PENDING, status: 'ACTIVE', verification: null, totpEnabled: true })
    expect((await sessionApi.me())?.totpEnabled).toBe(true)

    respond(200, { ...PENDING, totpEnabled: 'oui' })
    await expect(sessionApi.me()).rejects.toThrow()
  })

  it('AUTH-24, ADR 0055 : 403 MFA_REQUIRED n’est pas « anonyme » : le refus remonte aux gardes', async () => {
    respond(403, { status: 403, code: 'MFA_REQUIRED' })

    await expect(sessionApi.me()).rejects.toMatchObject({ status: 403, code: 'MFA_REQUIRED' })
  })

  it('AUTH-16 : un compte actif n’a pas de vérification, et un code mort a une expiration nulle', async () => {
    respond(200, { ...PENDING, status: 'ACTIVE', verification: null })
    expect((await sessionApi.me())?.verification).toBeNull()

    respond(200, { ...PENDING, verification: { codeExpiresAt: null, resendsRemaining: 0 } })
    expect((await sessionApi.me())?.verification).toEqual({
      codeExpiresAt: null,
      resendsRemaining: 0,
    })
  })

  it.each([
    ['un identifiant hors AUTH-01', { username: 'Valentin Dupont' }],
    ['un nom affiché avec un caractère de direction', { displayName: 'Val\u202Eentin' }],
    ['un nom affiché de plus de 50 caractères', { displayName: 'é'.repeat(51) }],
  ])('SEC-01, AUTH-01, ACC-03 : une réponse avec %s est refusée', async (_, override) => {
    respond(200, { ...PENDING, ...override })

    await expect(sessionApi.me()).rejects.toThrow()
  })

  it('AUTH-16 : 401 signifie « anonyme », sans erreur', async () => {
    respond(401, { status: 401, code: 'UNAUTHENTICATED' })

    expect(await sessionApi.me()).toBeNull()
  })

  it('A10 : toute autre erreur remonte, typée', async () => {
    respond(500, { status: 500, code: 'INTERNAL_ERROR' })

    await expect(sessionApi.me()).rejects.toBeInstanceOf(ApiError)
  })

  it.each([
    ['un état inconnu', { ...PENDING, status: 'DELETED' }],
    ['un identifiant qui n’est pas un UUID', { ...PENDING, id: '42' }],
    [
      'une date illisible',
      { ...PENDING, verification: { codeExpiresAt: 'demain', resendsRemaining: 1 } },
    ],
    [
      'un nombre de renvois négatif',
      { ...PENDING, verification: { codeExpiresAt: null, resendsRemaining: -1 } },
    ],
    ['un champ manquant', { ...PENDING, email: undefined }],
  ])('SEC-01 : %s est refusé par le schéma', async (_cas, body) => {
    respond(200, body)

    await expect(sessionApi.me()).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
  })

  it('AUTH-60 : reloadCsrf lit GET /api/v1/csrf', async () => {
    const fetchMock = respond(204, null)

    await sessionApi.reloadCsrf()

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/csrf')
  })

  it('SEC-01, ADR 0042 : un nom affiché avec un caractère inconnu des tables du navigateur se lit quand même', async () => {
    const displayName = `Valentin ${String.fromCodePoint(0x378)}`
    respond(200, { ...PENDING, displayName })

    expect((await sessionApi.me())?.displayName).toBe(displayName)
  })
})
