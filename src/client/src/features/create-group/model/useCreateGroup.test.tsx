import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GroupOpSignerProvider, type IGroupOpSigner } from '@/entities/message'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import type { Conversation } from '@/entities/conversation'
import { ApiError, NetworkError } from '@/shared/lib'
import type { ICreateGroupApi } from '../api/ICreateGroupApi'
import { CreateGroupApiProvider } from './createGroupPort'
import { useCreateGroup } from './useCreateGroup'

const GROUP: Conversation = {
  id: '0193a1b2-0000-7000-8000-000000000004',
  type: 'GROUP',
  name: 'Ski',
  members: [],
  createdAt: new Date(0),
  lastServerSeq: 0,
  lastSenderSeq: null,
  memberships: [],
  lastEnvelope: null,
  unreadCount: 0,
  left: false,
}

function setup(api: ICreateGroupApi) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidated = vi.spyOn(client, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <CreateGroupApiProvider api={api}>
        <GroupOpSignerProvider api={SIGNER}>{children}</GroupOpSignerProvider>
      </CreateGroupApiProvider>
    </QueryClientProvider>
  )
  return { client, invalidated, wrapper }
}

/** GRP-10 : doublure du signataire ; la signature est éprouvée dans entities/message et shared/crypto. */
const SIGNER: IGroupOpSigner = {
  act: (_me, _id, _type, _targets, _name, send) =>
    send({
      seq: 2,
      prevHash: 'A'.repeat(43),
      actorCertSerial: 'A'.repeat(22),
      at: '2026-12-03T10:00:00.000Z',
      signature: 'A'.repeat(86),
    }),
  create: (_me, _members, _name, send) =>
    send('01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9', {
      seq: 1,
      prevHash: 'A'.repeat(43),
      actorCertSerial: 'A'.repeat(22),
      at: '2026-12-03T10:00:00.000Z',
      signature: 'A'.repeat(86),
    }),
}

describe('features/create-group : créer un groupe (CNV-03, GRP-02, FRD-21)', () => {
  it('CNV-03 : le groupe créé est gardé, la liste relue, puis montré', async () => {
    const onCreated = vi.fn()
    const createGroup = vi.fn(() => Promise.resolve(GROUP))
    const { client, wrapper } = setup({ createGroup })
    const { result } = await renderHook(() => useCreateGroup('me', onCreated), { wrapper })

    result.current.create({ name: 'Ski', memberIds: ['a', 'b'] })

    await expect.poll(() => onCreated.mock.calls).toEqual([[GROUP.id]])
    expect(createGroup).toHaveBeenCalledWith(
      '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9',
      'Ski',
      ['a', 'b'],
      expect.objectContaining({ signature: 'A'.repeat(86) }),
    )
    expect(client.getQueryData(['conversations', 'detail', GROUP.id])).toEqual(GROUP)
  })

  it('GRP-01, ADR 0041 (point 4) : un nom refusé par le serveur se dit sous le champ', async () => {
    const { wrapper } = setup({
      createGroup: () =>
        Promise.reject(new ApiError(400, 'VALIDATION_FAILED', { fields: ['name'] })),
    })
    const { result } = await renderHook(() => useCreateGroup('me', () => undefined), { wrapper })

    result.current.create({ name: 'Ski', memberIds: ['a'] })

    await expect.poll(() => result.current.failure).toEqual({ kind: 'invalid-name' })
  })

  it('FRD-21 : un ami retiré entre-temps refuse le groupe, et la liste d’amis est relue', async () => {
    const { invalidated, wrapper } = setup({
      createGroup: () => Promise.reject(new ApiError(403, 'NOT_FRIENDS')),
    })
    const { result } = await renderHook(() => useCreateGroup('me', () => undefined), { wrapper })

    result.current.create({ name: 'Ski', memberIds: ['a'] })

    await expect.poll(() => result.current.failure).toEqual({ kind: 'not-friends' })
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ['friends'] })
  })

  it('CNV-03, A06 : deux créations rapprochées n’envoient qu’une requête', async () => {
    const createGroup = vi.fn(() => new Promise<never>(() => undefined))
    const { wrapper } = setup({ createGroup })
    const { result } = await renderHook(() => useCreateGroup('me', () => undefined), { wrapper })

    result.current.create({ name: 'Ski', memberIds: ['a'] })
    result.current.create({ name: 'Ski', memberIds: ['a'] })

    await expect.poll(() => createGroup.mock.calls.length).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(createGroup).toHaveBeenCalledTimes(1)
  })

  it('CNV-03, ADR 0041 (point 4) : une panne réseau reprend l’issue commune des formulaires', async () => {
    const { wrapper } = setup({ createGroup: () => Promise.reject(new NetworkError()) })
    const { result } = await renderHook(() => useCreateGroup('me', () => undefined), { wrapper })

    result.current.create({ name: 'Ski', memberIds: ['a'] })

    await expect.poll(() => result.current.failure).toEqual({ kind: 'network' })
  })

  it('SEC-04, ADR 0041 (point 4) : une création limitée (429) reprend l’alerte commune', async () => {
    const { wrapper } = setup({
      createGroup: () => Promise.reject(new ApiError(429, 'RATE_LIMITED')),
    })
    const { result } = await renderHook(() => useCreateGroup('me', () => undefined), { wrapper })

    result.current.create({ name: 'Ski', memberIds: ['a'] })

    await expect.poll(() => result.current.failure?.kind).toBe('rate-limited')
  })
})
