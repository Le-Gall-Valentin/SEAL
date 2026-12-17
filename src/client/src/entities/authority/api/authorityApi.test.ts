import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/lib'
import { authorityApi } from './authorityApi'

// Autorité des vecteurs (vectors/identity.json, section authority).
const AUTHORITY = {
  publicKey: '11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo',
  keyId: 'If4x36FUomE',
  fingerprint: '21FE31DFA154A261626BF854046FD2271B7BED4B6ABE45AA58877EF47F9721B9',
}

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('entities/authority : adaptateur de GET /api/v1/pki/ca (KEY-11)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('KEY-11 : rend la clé, son identifiant et son empreinte tels que servis', async () => {
    const fetchMock = respond(200, AUTHORITY)

    await expect(authorityApi.fetchAuthority()).resolves.toEqual(AUTHORITY)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/pki/ca')
  })

  it('A10 : le signal d’annulation de TanStack Query atteint fetch', async () => {
    const fetchMock = respond(200, AUTHORITY)
    const controller = new AbortController()

    await authorityApi.fetchAuthority(controller.signal)

    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
  })

  it.each([
    ['un champ en trop', { ...AUTHORITY, extra: 1 }],
    ['une clé de 31 octets', { ...AUTHORITY, publicKey: AUTHORITY.publicKey.slice(1) }],
    ['une clé en base64 standard', { ...AUTHORITY, publicKey: `${AUTHORITY.publicKey.slice(1)}+` }],
    ['un keyId de 7 octets', { ...AUTHORITY, keyId: AUTHORITY.keyId.slice(2) }],
    [
      'une empreinte en minuscules',
      { ...AUTHORITY, fingerprint: AUTHORITY.fingerprint.toLowerCase() },
    ],
    ['une empreinte tronquée', { ...AUTHORITY, fingerprint: AUTHORITY.fingerprint.slice(1) }],
    ['un champ absent', { publicKey: AUTHORITY.publicKey, keyId: AUTHORITY.keyId }],
  ])('SEC-01 : %s est refusé', async (_, body) => {
    respond(200, body)

    await expect(authorityApi.fetchAuthority()).rejects.toBeInstanceOf(ApiError)
  })

  it('A10 : une erreur du serveur remonte, typée', async () => {
    respond(500, { status: 500, code: 'INTERNAL_ERROR' })

    await expect(authorityApi.fetchAuthority()).rejects.toBeInstanceOf(ApiError)
  })
})

describe('entities/authority : adaptateur de GET /api/v1/pki/crl (KEY-13, ADR 0049)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const SERVED = {
    issuedAt: '2026-12-02T10:00:00.123Z',
    nextUpdate: '2026-12-02T11:00:00.123Z',
    revoked: [
      { serial: 'EBESExQVFhcYGRobHB0eHw', revokedAt: '2026-12-01T09:30:00.250Z', reason: 4 },
    ],
    signature: 'A'.repeat(86),
  }

  it('KEY-13 : rend la liste, dates en millisecondes', async () => {
    const fetchMock = respond(200, SERVED)

    await expect(authorityApi.fetchRevocationList()).resolves.toEqual({
      issuedAt: Date.parse(SERVED.issuedAt),
      nextUpdate: Date.parse(SERVED.nextUpdate),
      revoked: [
        {
          serial: 'EBESExQVFhcYGRobHB0eHw',
          revokedAt: Date.parse('2026-12-01T09:30:00.250Z'),
          reason: 4,
        },
      ],
      signature: 'A'.repeat(86),
    })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/pki/crl')
  })

  it.each([
    ['un champ en trop', { ...SERVED, x: 1 }],
    [
      'un numéro de série de 15 octets',
      { ...SERVED, revoked: [{ ...SERVED.revoked[0], serial: 'EBESExQVFhcYGRobHB0e' }] },
    ],
    ['un motif hors d’un octet', { ...SERVED, revoked: [{ ...SERVED.revoked[0], reason: 256 }] }],
    ['une signature tronquée', { ...SERVED, signature: 'A'.repeat(85) }],
  ])('SEC-01 : %s est refusé', async (_name, body) => {
    respond(200, body)

    await expect(authorityApi.fetchRevocationList()).rejects.toThrow()
  })
})

describe('entities/authority : adaptateur du journal de transparence (KEY-15, ADR 0059)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const HASH = 'A'.repeat(43)
  const STH = {
    treeSize: 3,
    rootHash: HASH,
    timestamp: '2026-12-17T10:00:00.123Z',
    signature: 'B'.repeat(86),
  }

  it('KEY-15 : rend la tête, date en millisecondes', async () => {
    const fetchMock = respond(200, STH)

    await expect(authorityApi.fetchTreeHead()).resolves.toEqual({
      ...STH,
      timestamp: Date.parse(STH.timestamp),
    })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/pki/log/sth')
  })

  it('KEY-15 : demande l’inclusion pour la taille de la tête lue, numéro de série encodé', async () => {
    const fetchMock = respond(200, { leafIndex: 1, treeSize: 3, path: [HASH, HASH] })

    await expect(authorityApi.fetchInclusion('EBESExQVFhcYGRobHB0eHw', 3)).resolves.toEqual({
      leafIndex: 1,
      treeSize: 3,
      path: [HASH, HASH],
    })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/v1/pki/log/inclusion?serial=EBESExQVFhcYGRobHB0eHw&treeSize=3',
    )
  })

  it('KEY-15 : un certificat absent du journal (404 NOT_FOUND) rend undefined', async () => {
    respond(404, { status: 404, code: 'NOT_FOUND' })

    await expect(authorityApi.fetchInclusion('EBESExQVFhcYGRobHB0eHw', 3)).resolves.toBeUndefined()
  })

  it('A10 : une autre erreur de l’inclusion remonte, typée', async () => {
    respond(500, { status: 500, code: 'INTERNAL_ERROR' })

    await expect(authorityApi.fetchInclusion('EBESExQVFhcYGRobHB0eHw', 3)).rejects.toBeInstanceOf(
      ApiError,
    )
  })

  it('KEY-15 : rend la preuve de cohérence entre deux tailles', async () => {
    const fetchMock = respond(200, { proof: [HASH] })

    await expect(authorityApi.fetchConsistency(2, 3)).resolves.toEqual([HASH])
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/pki/log/consistency?from=2&to=3')
  })

  it.each([
    ['sth', () => authorityApi.fetchTreeHead(), { ...STH, x: 1 }],
    ['sth', () => authorityApi.fetchTreeHead(), { ...STH, treeSize: -1 }],
    ['sth', () => authorityApi.fetchTreeHead(), { ...STH, rootHash: 'A'.repeat(42) }],
    [
      'inclusion',
      () => authorityApi.fetchInclusion('A', 1),
      { leafIndex: 0, treeSize: 1, path: ['A'] },
    ],
    [
      'inclusion',
      () => authorityApi.fetchInclusion('A', 1),
      { leafIndex: 0, treeSize: 1, path: Array.from({ length: 65 }, () => HASH) },
    ],
    ['consistency', () => authorityApi.fetchConsistency(1, 2), { proof: [HASH], x: 1 }],
  ])('SEC-01 : une réponse %s hors du contrat est refusée', async (_route, call, body) => {
    respond(200, body)

    await expect(call()).rejects.toThrow()
  })
})
