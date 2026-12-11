import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'

const request = vi.fn<(path: string, schema: z.ZodType, options?: unknown) => Promise<unknown>>()

vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api')>()),
  request: async (path: string, schema: z.ZodType, options?: unknown) =>
    schema.parse(await request(path, schema, options)),
}))

const { createGroupApi } = await import('./createGroupApi')

const ME = '0192f7a1-0000-7000-8000-000000000001'
const FRIEND = '0192f7a1-0000-7000-8000-000000000002'
const VIEW = {
  id: '0193a1b2-0000-7000-8000-000000000003',
  type: 'GROUP',
  name: 'Été',
  members: [
    { userId: ME, username: 'moi', displayName: 'Moi', role: 'ADMIN', deleted: false },
    {
      userId: FRIEND,
      username: 'camille.t',
      displayName: 'Camille',
      role: 'MEMBER',
      deleted: false,
    },
  ],
  createdAt: '2026-11-24T20:10:25.537696Z',
  lastServerSeq: 0,
  unreadCount: 0,
  left: false,
  lastSenderSeq: null,
  lastEnvelope: null,
  memberships: [],
}

/** GRP-10 : une opération signée, opaque pour l'adaptateur, qui la transmet telle quelle (ADR 0051). */
const GROUP_ID = '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9'

const OP = {
  seq: 2,
  prevHash: 'A'.repeat(43),
  actorCertSerial: 'A'.repeat(22),
  at: '2026-12-03T10:00:00.000Z',
  signature: 'A'.repeat(86),
}

describe('features/create-group : adaptateur de la création (CNV-03, GRP-02)', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('CNV-03, SEC-01, GRP-10 : identifiant, nom en NFC, membres et CREATE signé envoyés, vue rendue', async () => {
    request.mockResolvedValue(VIEW)

    const group = await createGroupApi.createGroup(GROUP_ID, 'E\u0301te\u0301', [FRIEND], OP)

    expect(request).toHaveBeenCalledWith('/api/v1/conversations/group', expect.anything(), {
      method: 'POST',
      body: { conversationId: GROUP_ID, name: 'Été', memberIds: [FRIEND], op: OP },
    })
    expect(group.name).toBe('Été')
    expect(group.members).toHaveLength(2)
  })
})
