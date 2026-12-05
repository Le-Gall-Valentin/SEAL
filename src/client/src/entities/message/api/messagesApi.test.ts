import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import { ApiError } from '@/shared/lib'

const calls: string[] = []
let response: unknown
let failure: Error | undefined

// Doublure de shared/api fidèle à request() : la réponse passe par le schéma de l'adaptateur (SEC-01).
vi.mock('@/shared/api', async (original) => ({
  ...(await original<typeof import('@/shared/api')>()),
  PAGE_LIMIT: 50,
  request: (path: string, schema: z.ZodType) => {
    calls.push(path)
    if (failure !== undefined) {
      return Promise.reject(failure)
    }
    const parsed = schema.safeParse(response)
    return parsed.success
      ? Promise.resolve(parsed.data)
      : Promise.reject(new ApiError(200, 'INTERNAL_ERROR'))
  },
}))

const { messagesApi } = await import('./messagesApi')

const CONVERSATION = '0193a1b2-0000-7000-8000-000000000003'
const USER_ID = '0192f7a1-ffff-7000-8000-00000000a11c'
const B16 = 'AAAAAAAAAAAAAAAAAAAAAA'
const B32 = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
const B64 = 'A'.repeat(86)
const CERTIFICATE = {
  serial: B16,
  issuerKeyId: 'If4x36FUomE',
  subjectId: USER_ID,
  username: 'valentin.dupont',
  ikPublic: B32,
  notBefore: '2026-11-01T00:00:00Z',
  notAfter: '2027-11-01T00:00:00Z',
  usage: 1,
  signature: B64,
}
const ITEM = { serverSeq: 4, serverReceivedAt: '2026-11-29T10:00:00.123Z', envelope: { v: 1 } }

describe('entities/message : adaptateur des messages (CNV-05, 14.3, API-02)', () => {
  afterEach(() => {
    calls.length = 0
    failure = undefined
  })

  it('CNV-05 : une page d’historique, dates en millisecondes, curseur suivant', async () => {
    response = { items: [ITEM], next: 4 }

    const page = await messagesApi.history(CONVERSATION, { before: 9, limit: 20 })

    expect(calls).toEqual([`/api/v1/conversations/${CONVERSATION}/messages?before=9&limit=20`])
    expect(page).toEqual({
      items: [
        { serverSeq: 4, serverReceivedAt: Date.parse(ITEM.serverReceivedAt), envelope: { v: 1 } },
      ],
      next: 4,
    })
  })

  it('CNV-05, TRN-15 : le rattrapage passe after ; sans curseur, les derniers', async () => {
    response = { items: [], next: null }

    await messagesApi.history(CONVERSATION, { after: 3 })
    await messagesApi.history(CONVERSATION, {})

    expect(calls).toEqual([
      `/api/v1/conversations/${CONVERSATION}/messages?after=3`,
      `/api/v1/conversations/${CONVERSATION}/messages`,
    ])
  })

  it.each([
    ['un champ en trop', { items: [{ ...ITEM, extra: 1 }], next: null }],
    ['un serverSeq de 0', { items: [{ ...ITEM, serverSeq: 0 }], next: null }],
    ['une enveloppe qui n’est pas un objet', { items: [{ ...ITEM, envelope: 'x' }], next: null }],
    ['51 éléments', { items: Array.from({ length: 51 }, () => ITEM), next: null }],
  ])('SEC-01 : refuse une page avec %s', async (_cas, body) => {
    response = body

    await expect(messagesApi.history(CONVERSATION, {})).rejects.toThrow()
  })

  it('14.3, ADR 0043 point 10 : le certificat par numéro de série, avec sa révocation en millisecondes', async () => {
    response = { ...CERTIFICATE, revokedAt: '2026-11-20T08:00:00Z' }

    const certificate = await messagesApi.certificate(B16)

    expect(calls).toEqual([`/api/v1/keys/certificates/${B16}`])
    expect(certificate).toMatchObject({
      serial: B16,
      notBefore: Date.parse('2026-11-01T00:00:00Z'),
      revokedAt: Date.parse('2026-11-20T08:00:00Z'),
    })
    response = { ...CERTIFICATE, revokedAt: null }
    await expect(messagesApi.certificate(B16)).resolves.toMatchObject({ revokedAt: null })
  })

  it('14.3 : un certificat inconnu ou hors d’accès (404 KEY_NOT_FOUND) rend undefined ; une autre erreur remonte', async () => {
    failure = new ApiError(404, 'KEY_NOT_FOUND')
    await expect(messagesApi.certificate(B16)).resolves.toBeUndefined()
    await expect(messagesApi.userKeys(USER_ID)).resolves.toBeUndefined()

    failure = new ApiError(500, 'INTERNAL_ERROR')
    await expect(messagesApi.certificate(B16)).rejects.toThrow(ApiError)
  })

  it('API-02, KEY-20 : les clés d’un membre, certificat et sous-clés', async () => {
    response = { certificate: CERTIFICATE, subkeys: [] }

    await expect(messagesApi.userKeys(USER_ID)).resolves.toMatchObject({ subkeys: [] })
    expect(calls).toEqual([`/api/v1/users/${USER_ID}/keys`])
  })
})

describe('entities/message : accusés d’un message (NR-05, ADR 0049 décision 13)', () => {
  const MESSAGE = '0193a1b2-0000-7000-8000-000000000009'
  const RECEIPT = {
    kind: 2,
    messageId: MESSAGE,
    conversationId: CONVERSATION,
    recipientId: USER_ID,
    recipientCertSerial: B16,
    payloadHash: B32,
    at: '2026-12-02T10:00:00Z',
    signature: B64,
  }

  it('NR-05 : les accusés se lisent, date en millisecondes', async () => {
    response = { items: [RECEIPT] }
    failure = undefined
    calls.length = 0

    await expect(messagesApi.receipts(MESSAGE)).resolves.toEqual([
      { ...RECEIPT, at: Date.parse('2026-12-02T10:00:00Z') },
    ])
    expect(calls).toEqual([`/api/v1/messages/${MESSAGE}/receipts`])
  })

  it.each([
    ['un type inconnu', { ...RECEIPT, kind: 3 }],
    ['un champ en trop', { ...RECEIPT, x: 1 }],
    ['une empreinte tronquée', { ...RECEIPT, payloadHash: 'AAAA' }],
  ])('SEC-01 : %s est refusé', async (_name, receipt) => {
    response = { items: [receipt] }
    failure = undefined

    await expect(messagesApi.receipts(MESSAGE)).rejects.toThrow()
  })
})

describe('entities/message : journal d’un groupe (GRP-12, ADR 0051 décision 5)', () => {
  const OP = {
    conversationId: CONVERSATION,
    seq: 2,
    actorId: USER_ID,
    type: 2,
    prevHash: B32,
    actorCertSerial: B16,
    targets: ['0192f7a1-ffff-7000-8000-000000000b0b'],
    name: '',
    at: '2026-12-03T10:00:00.123Z',
    signature: B64,
  }

  beforeEach(() => {
    calls.length = 0
    failure = undefined
  })

  it('GRP-12 : une page du journal après un seq, date en millisecondes, curseur suivant', async () => {
    response = { items: [OP], next: 2 }

    const page = await messagesApi.groupOps(CONVERSATION, 1)

    expect(calls).toEqual([`/api/v1/conversations/${CONVERSATION}/ops?after=1&limit=50`])
    expect(page).toEqual({ items: [{ ...OP, at: Date.parse(OP.at) }], next: 2 })
  })

  it.each<[string, unknown]>([
    ['un type inconnu', { ...OP, type: 6 }],
    ['un champ en trop', { ...OP, extra: 1 }],
    ['un prevHash de 31 octets', { ...OP, prevHash: 'A'.repeat(42) }],
    ['un identifiant en majuscules', { ...OP, actorId: USER_ID.toUpperCase() }],
  ])('SEC-01 : une opération avec %s est refusée', async (_name, item) => {
    response = { items: [item], next: null }

    await expect(messagesApi.groupOps(CONVERSATION, 0)).rejects.toBeInstanceOf(ApiError)
  })

  it('GRP-10 : group.op se lit strictement ; hors schéma, rien', async () => {
    const { parseRelayedGroupOp } = await import('./messagesApi')

    expect(parseRelayedGroupOp(OP)).toEqual({ ...OP, at: Date.parse(OP.at) })
    expect(parseRelayedGroupOp({ ...OP, seq: 0 })).toBeNull()
  })
})
