import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring/@x/message'
import type { ContactEntry, Keyring, KeyStore, OpenedMessage } from '@/shared/crypto'
import type { HistoryPage, IMessagesApi, StoredEnvelope } from '../api/IMessagesApi'
import { messagesKey, receiveRealtime } from './messageCache'
import { MessagesApiProvider } from './messagesPort'
import { type OpenConversation, useConversationMessages } from './useConversationMessages'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CAROL = '0192f7a1-0000-7000-8000-0000000000c1'
const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const RECEIVED = 1_764_400_000_000
const BOB_IK = new Uint8Array(32).fill(7)

interface Fake {
  readonly senderSeq: number
  readonly recipientIds?: readonly string[]
  readonly ik?: Uint8Array
}

// CDC 7.7 : la cryptographie est éprouvée dans shared/crypto ; ici, l'enveloppe factice dit ce que l'ouverture rend.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  openMessage: (
    _store: unknown,
    _keyring: unknown,
    envelope: { fake: Fake },
  ): Promise<OpenedMessage> =>
    Promise.resolve({
      status: 'verified',
      message: {
        v: 1,
        suite: 'SEAL1-X25519-A256GCM-ED25519',
        messageId: 'm',
        conversationId: CONV,
        senderId: BOB,
        senderCertSerial: new Uint8Array(16).fill(1),
        conversationType: 2,
        sentAt: RECEIVED,
        senderSeq: envelope.fake.senderSeq,
        groupSeq: 0,
        salt: new Uint8Array(16),
        recipientIds: [...(envelope.fake.recipientIds ?? [ME, BOB])],
        contentType: 'text/plain',
        body: `texte secret ${String(envelope.fake.senderSeq)}`,
        senderIkPublic: Uint8Array.from(envelope.fake.ik ?? BOB_IK),
        signedPayload: new Uint8Array(1),
        signature: new Uint8Array(64),
      },
    }),
}))

function item(serverSeq: number, fake: Fake = { senderSeq: serverSeq }): StoredEnvelope {
  return {
    serverSeq,
    serverReceivedAt: RECEIVED,
    envelope: {
      messageId: `0193a1b2-0000-7000-8000-${String(serverSeq).padStart(12, '0')}`,
      senderCertSerial: 'EBESExQVFhcYGRobHB0eHw',
      fake,
    },
  }
}

const PERIODS = [
  { userId: ME, joinedSeq: 0, leftSeq: null },
  { userId: BOB, joinedSeq: 0, leftSeq: null },
]

function setup(
  pages: HistoryPage[],
  contacts = new Map<string, ContactEntry>(),
  failingSerial?: string,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const cursors: unknown[] = []
  const api: IMessagesApi = {
    history: (_id, cursor) => {
      cursors.push(cursor)
      return Promise.resolve(pages.shift() ?? { items: [], next: null })
    },
    certificate: (serial) =>
      serial === failingSerial
        ? Promise.reject(new Error('réseau'))
        : Promise.resolve({
            serial,
            issuerKeyId: 'If4x36FUomE',
            subjectId: BOB,
            username: 'bob',
            ikPublic: 'A'.repeat(43),
            notBefore: 0,
            notAfter: RECEIVED * 2,
            usage: 1,
            signature: 'A'.repeat(86),
            revokedAt: null,
          }),
    userKeys: () => Promise.reject(new Error('non attendu')),
  }
  const never = () => Promise.reject(new Error('non attendu'))
  const store: KeyStore = {
    loadKeyring: () => Promise.resolve({ userId: ME } as Keyring),
    saveKeyring: never,
    loadCertificate: never,
    loadAuthority: never,
    loadContact: (_ownerId, userId) => Promise.resolve(contacts.get(userId)),
    updateContact: (_ownerId, userId, change) => {
      const next = change(contacts.get(userId))
      contacts.set(userId, next)
      return Promise.resolve(next)
    },
    close: () => undefined,
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <KeyStoreProvider api={store}>
        <MessagesApiProvider api={api}>{children}</MessagesApiProvider>
      </KeyStoreProvider>
    </QueryClientProvider>
  )
  return { client, cursors, wrapper, contacts }
}

const VIEW: OpenConversation = { id: CONV, lastServerSeq: 10, memberships: PERIODS }

describe('entities/message : conversation ouverte (CDC 7.7, CNV-05, KEY-41)', () => {
  it('CNV-05, NR-01 : la dernière page se lit, chaque message s’ouvre vérifié avec son texte', async () => {
    const { cursors, wrapper } = setup([{ items: [item(1), item(2)], next: null }])

    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })

    await expect
      .poll(() => result.current.messages.map((message) => [message.status, message.body]))
      .toEqual([
        ['verified', 'texte secret 1'],
        ['verified', 'texte secret 2'],
      ])
    expect(cursors).toEqual([{}])
  })

  it('MSG-27, 7.7 étape 2 : msg.new s’ajoute sans requête ; reçu deux fois, il n’apparaît qu’une fois', async () => {
    const { client, cursors, wrapper } = setup([{ items: [item(1)], next: null }])
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.messages).toHaveLength(1)

    receiveRealtime(client, { conversationId: CONV, ...item(2) })
    receiveRealtime(client, { conversationId: CONV, ...item(2) })

    await expect
      .poll(() => result.current.messages.map((message) => message.status))
      .toEqual(['verified', 'verified'])
    expect(cursors).toEqual([{}])
  })

  it('ADR 0046 décision 10 : un destinataire inconnu au-delà de la vue laisse pending et prévient une fois, sans requête', async () => {
    const { cursors, wrapper } = setup([
      { items: [item(11, { senderSeq: 1, recipientIds: [ME, BOB, CAROL] })], next: null },
    ])
    const stale = vi.fn()
    const { result, rerender } = await renderHook(
      (props?: { view: OpenConversation }) =>
        useConversationMessages(props?.view ?? VIEW, ME, stale),
      { wrapper, initialProps: { view: VIEW } },
    )

    await expect.poll(() => stale).toHaveBeenCalledOnce()
    expect(result.current.messages[0]).toMatchObject({ status: 'pending', body: null })
    expect(cursors).toEqual([{}])

    await rerender({
      view: {
        id: CONV,
        lastServerSeq: 11,
        memberships: [...PERIODS, { userId: CAROL, joinedSeq: 10, leftSeq: null }],
      },
    })
    await expect.poll(() => result.current.messages[0]?.status).toBe('verified')
  })

  it('KEY-41, ADR 0047 point 2 : le cache de requêtes ne garde aucun texte clair', async () => {
    const { client, wrapper } = setup([{ items: [item(1)], next: null }])
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.messages[0]?.body).toBe('texte secret 1')

    const cached = JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    )

    expect(cached).not.toContain('texte secret')
    expect(client.getQueryData(messagesKey(CONV))).toBeDefined()
  })

  it('CNV-05, ADR 0047 point 1 : une page plus ancienne se lit par before, et la séquence se rejuge', async () => {
    const { cursors, wrapper } = setup([
      { items: [item(5, { senderSeq: 3 })], next: 5 },
      { items: [item(2, { senderSeq: 1 })], next: null },
    ])
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.messages[0]?.status).toBe('verified')
    expect(result.current.hasOlder).toBe(true)

    await result.current.loadOlder()

    await expect
      .poll(() => result.current.messages.map((message) => message.status))
      .toEqual(['verified', 'gap'])
    expect(cursors).toEqual([{}, { before: 5 }])
    expect(result.current.hasOlder).toBe(false)
  })

  it('KEY-51 : la nouvelle clé d’un contact donne key_changed, puis verified une fois acceptée', async () => {
    const known: ContactEntry = {
      ownerId: ME,
      userId: BOB,
      certSerial: new Uint8Array(16).fill(1),
      ikPublic: new Uint8Array(32).fill(2),
      firstSeenAt: 0,
      verifiedAt: null,
      pending: null,
      formerIkPublics: [],
    }
    const { wrapper } = setup([{ items: [item(1)], next: null }], new Map([[BOB, known]]))
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.messages[0]?.status).toBe('key_changed')

    await result.current.acceptKey(BOB, BOB_IK)

    await expect.poll(() => result.current.messages[0]?.status).toBe('verified')
  })

  it('A10 : un message en erreur (certificat illisible) reste pending sans bloquer les suivants', async () => {
    const broken = {
      ...item(1),
      envelope: { ...item(1).envelope, senderCertSerial: 'CASSECASSECASSECASSE00' },
    }
    const { wrapper } = setup(
      [{ items: [broken, item(2)], next: null }],
      new Map(),
      'CASSECASSECASSECASSE00',
    )

    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })

    await expect
      .poll(() => result.current.messages.map((message) => message.status))
      .toEqual(['pending', 'verified'])
  })
})
