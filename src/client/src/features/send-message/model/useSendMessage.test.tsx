import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { FriendsApiProvider, type IFriendsApi } from '@/entities/friend'
import { KeyStoreProvider } from '@/entities/keyring'
import { type IMessagesApi, MessagesApiProvider } from '@/entities/message'
import type { ChosenSubkey, Keyring, KeyStore } from '@/shared/crypto'
import type { IRealtimeApi } from '@/entities/session'
import { ApiError } from '@/shared/lib'
import { createSendMessageApi } from '../api/sendMessageApi'
import { SendMessageApiProvider } from './sendMessagePort'
import type { SendTarget } from './sendMessage'
import { useSendMessage } from './useSendMessage'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const MESSAGE = '0193a1b2-0000-7000-8000-000000000001'
const IK = new Uint8Array(32).fill(1)

// La cryptographie est éprouvée dans shared/crypto ; ici, choix et scellement sont des doublures.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  chooseSubkey: (_store: unknown, _served: unknown, recipientId: string): Promise<ChosenSubkey> =>
    Promise.resolve({
      recipientId,
      certSerial: new Uint8Array(16),
      ikPublic: new Uint8Array(32).fill(recipientId === ME ? 1 : 2),
      notBefore: 0,
      ekId: new Uint8Array(16),
      ekPublic: new Uint8Array(32),
    }),
  sealMessage: () => Promise.resolve({ v: 1, messageId: MESSAGE }),
}))

const TARGET: SendTarget = {
  id: CONV,
  type: 'DIRECT',
  memberIds: [ME, BOB],
  lastSenderSeq: null,
  groupSeq: 0,
}

function friendsOf(...ids: string[]): IFriendsApi {
  const items = ids.map((userId) => ({
    userId,
    username: userId,
    displayName: userId,
    friendsSince: new Date(0),
    lastInteractionAt: null,
    interactionCount30d: 0,
  }))
  const none = () => Promise.resolve({ items: [], next: null })
  return {
    friends: () => Promise.resolve({ items, next: null }),
    receivedRequests: none,
    sentRequests: none,
  }
}

function setup(
  keyring: Keyring | undefined,
  missingMember?: string,
  friends = friendsOf(BOB),
  refusals = 0,
) {
  let refused = 0
  const client = new QueryClient()
  const sent: unknown[] = []
  const realtime: IRealtimeApi = {
    connect: () => () => undefined,
    send: (type, payload) => {
      if (refused < refusals) {
        refused += 1
        return Promise.reject(new ApiError(0, 'RATE_LIMITED', { retryAfterSeconds: 3 }))
      }
      sent.push({ type, payload })
      return Promise.resolve({
        messageId: MESSAGE,
        serverSeq: sent.length,
        serverReceivedAt: '2026-11-29T10:00:00Z',
        timestampToken: {},
      })
    },
  }
  const certificate = {
    serial: 'S',
    issuerKeyId: 'I',
    subjectId: ME,
    username: 'moi',
    ikPublic: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE',
    notBefore: 0,
    notAfter: 1,
    usage: 1,
    signature: 'G',
  }
  const messages: IMessagesApi = {
    history: () => Promise.reject(new Error('non attendu')),
    certificate: () => Promise.reject(new Error('non attendu')),
    receipts: () => Promise.resolve([]),
    groupOps: () => Promise.resolve({ items: [], next: null }),
    userKeys: (userId) =>
      Promise.resolve(userId === missingMember ? undefined : { certificate, subkeys: [] }),
  }
  const never = () => Promise.reject(new Error('non attendu'))
  const store: KeyStore = {
    loadKeyring: () => Promise.resolve(keyring),
    saveKeyring: never,
    loadCertificate: () =>
      Promise.resolve({
        serial: new Uint8Array(16).fill(3),
        issuerKeyId: new Uint8Array(8),
        subjectId: ME,
        username: 'moi',
        ikPublic: IK,
        notBefore: 0,
        notAfter: 1,
        usage: 1,
        signature: new Uint8Array(64),
      }),
    loadAuthority: never,
    loadContact: () => Promise.resolve(undefined),
    updateContact: (_ownerId, _userId, change) => Promise.resolve(change(undefined)),
    loadGroupHead: () => Promise.resolve(undefined),
    advanceGroupHead: () => Promise.resolve(),
    close: () => undefined,
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <SendMessageApiProvider api={createSendMessageApi(realtime)}>
        <MessagesApiProvider api={messages}>
          <FriendsApiProvider api={friends}>
            <KeyStoreProvider api={store}>{children}</KeyStoreProvider>
          </FriendsApiProvider>
        </MessagesApiProvider>
      </SendMessageApiProvider>
    </QueryClientProvider>
  )
  return { client, sent, wrapper }
}

describe('features/send-message : envoi depuis l’écran (CDC 7.5)', () => {
  it('MSG-27, ADR 0046 décision 3 : deux envois de suite prennent senderSeq 1 puis 2, avec le numéro de série enregistré', async () => {
    const { sent, wrapper } = setup({
      userId: ME,
      identityPublicKey: IK,
      subkeys: [],
      createdAt: 0,
    })
    const { result } = await renderHook(() => useSendMessage(ME, () => Promise.resolve(TARGET)), {
      wrapper,
    })

    await expect(result.current(TARGET, 'un')).resolves.toMatchObject({ ok: true, senderSeq: 1 })
    await expect(result.current(TARGET, 'deux')).resolves.toMatchObject({ ok: true, senderSeq: 2 })

    expect(sent).toEqual([
      { type: 'msg.send', payload: { envelope: { v: 1, messageId: MESSAGE }, senderSeq: 1 } },
      { type: 'msg.send', payload: { envelope: { v: 1, messageId: MESSAGE }, senderSeq: 2 } },
    ])
  })

  it('MSG-26, ADR 0063 : un envoi refusé par la limite, puis renvoyé tel quel, ne laisse aucun trou dans les senderSeq envoyés', async () => {
    const { sent, wrapper } = setup(
      { userId: ME, identityPublicKey: IK, subkeys: [], createdAt: 0 },
      undefined,
      friendsOf(BOB),
      1,
    )
    const { result } = await renderHook(() => useSendMessage(ME, () => Promise.resolve(TARGET)), {
      wrapper,
    })

    await expect(result.current(TARGET, 'un')).resolves.toMatchObject({
      ok: false,
      reason: 'rate_limited',
    })
    await expect(result.current(TARGET, 'un')).resolves.toMatchObject({ ok: true, senderSeq: 1 })
    // La vue n'a pas bougé (lastSenderSeq null) : c'est la réservation locale qui avance après la reprise.
    await expect(result.current(TARGET, 'deux')).resolves.toMatchObject({ ok: true, senderSeq: 2 })

    expect(sent).toEqual([
      { type: 'msg.send', payload: { envelope: { v: 1, messageId: MESSAGE }, senderSeq: 1 } },
      { type: 'msg.send', payload: { envelope: { v: 1, messageId: MESSAGE }, senderSeq: 2 } },
    ])
  })

  it('ADR 0046 décision 3 : l’accusé avance le dernier senderSeq de la vue en cache, liste comprise', async () => {
    const { client, wrapper } = setup({
      userId: ME,
      identityPublicKey: IK,
      subkeys: [],
      createdAt: 0,
    })
    client.setQueryData(['conversations', 'list'], [{ id: CONV, lastSenderSeq: null }])
    client.setQueryData(['conversations', 'detail', CONV], { id: CONV, lastSenderSeq: null })
    const { result } = await renderHook(() => useSendMessage(ME, () => Promise.resolve(TARGET)), {
      wrapper,
    })

    await result.current(TARGET, 'un')

    expect(client.getQueryData(['conversations', 'list'])).toEqual([{ id: CONV, lastSenderSeq: 1 }])
    expect(client.getQueryData(['conversations', 'detail', CONV])).toEqual({
      id: CONV,
      lastSenderSeq: 1,
    })
  })

  it('KEY-34 : sans trousseau sur l’appareil, rien ne part et la garde des clés est relue', async () => {
    const { client, sent, wrapper } = setup(undefined)
    const { result } = await renderHook(() => useSendMessage(ME, () => Promise.resolve(TARGET)), {
      wrapper,
    })

    await expect(result.current(TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'identity_replaced',
    })

    expect(sent).toEqual([])
    expect(client.getQueryData(['keyring', ME, 'recheck'])).toBe(true)
  })

  it('7.5 étape 2 : un membre sans clés servies (404) rend key_unavailable, sans exception', async () => {
    const { sent, wrapper } = setup(
      { userId: ME, identityPublicKey: IK, subkeys: [], createdAt: 0 },
      BOB,
    )
    const { result } = await renderHook(() => useSendMessage(ME, () => Promise.resolve(TARGET)), {
      wrapper,
    })

    await expect(result.current(TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'key_unavailable',
    })
    expect(sent).toEqual([])
  })

  it('ADR 0061 (décision 4), CNV-02 : hors amitié, des clés refusées (404) rendent not_friends en directe', async () => {
    const { sent, wrapper } = setup(
      { userId: ME, identityPublicKey: IK, subkeys: [], createdAt: 0 },
      BOB,
      friendsOf(),
    )
    const { result } = await renderHook(() => useSendMessage(ME, () => Promise.resolve(TARGET)), {
      wrapper,
    })

    await expect(result.current(TARGET, 'x')).resolves.toEqual({
      ok: false,
      reason: 'not_friends',
    })
    expect(sent).toEqual([])
  })
})
