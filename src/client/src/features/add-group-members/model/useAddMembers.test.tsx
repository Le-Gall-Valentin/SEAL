import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GroupOpSignerProvider, type IGroupOpSigner } from '@/entities/message'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { ApiError } from '@/shared/lib'
import { AddMembersApiProvider } from './addMembersPort'
import { useAddMembers } from './useAddMembers'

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

describe('features/add-group-members : un seul envoi à la fois (A06)', () => {
  it('GRP-03, A06 : deux demandes rapprochées n’envoient qu’une requête', async () => {
    const call = vi.fn(() => new Promise<never>(() => undefined))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <AddMembersApiProvider api={{ admit: call }}>
          <GroupOpSignerProvider api={SIGNER}>{children}</GroupOpSignerProvider>
        </AddMembersApiProvider>
      </QueryClientProvider>
    )
    const { result } = await renderHook(() => useAddMembers('me', () => undefined), { wrapper })

    result.current.admit({ conversationId: 'g-1', userIds: ['u-1'] })
    result.current.admit({ conversationId: 'g-1', userIds: ['u-1'] })

    await expect.poll(() => call.mock.calls.length).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('GRP-01, ADR 0041 (point 4) : un groupe plein relit la conversation, pour des places à jour', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidated = vi.spyOn(client, 'invalidateQueries')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <AddMembersApiProvider
          api={{ admit: () => Promise.reject(new ApiError(409, 'GROUP_FULL')) }}
        >
          <GroupOpSignerProvider api={SIGNER}>{children}</GroupOpSignerProvider>
        </AddMembersApiProvider>
      </QueryClientProvider>
    )
    const { result } = await renderHook(() => useAddMembers('me', () => undefined), { wrapper })

    result.current.admit({ conversationId: 'g-1', userIds: ['u-1'] })

    await expect.poll(() => result.current.failure).toEqual({ kind: 'group-full' })
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ['conversations'] })
  })

  it('CNV-06, ADR 0041 (point 4) : un groupe disparu (NOT_FOUND) s’annonce et relit les conversations', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidated = vi.spyOn(client, 'invalidateQueries')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <AddMembersApiProvider
          api={{ admit: () => Promise.reject(new ApiError(404, 'NOT_FOUND')) }}
        >
          <GroupOpSignerProvider api={SIGNER}>{children}</GroupOpSignerProvider>
        </AddMembersApiProvider>
      </QueryClientProvider>
    )
    const { result } = await renderHook(() => useAddMembers('me', () => undefined), { wrapper })

    result.current.admit({ conversationId: 'g-1', userIds: ['u-1'] })

    await expect.poll(() => result.current.failure).toEqual({ kind: 'gone' })
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ['conversations'] })
  })
})
