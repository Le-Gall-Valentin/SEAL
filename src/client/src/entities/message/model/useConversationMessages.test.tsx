import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring/@x/message'
import { ClockProvider } from '@/shared/lib'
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

const openings = vi.hoisted(() => ({ count: 0 }))

// CDC 7.7 : la cryptographie est éprouvée dans shared/crypto ; ici, l'enveloppe factice dit ce que l'ouverture rend.
vi.mock('@/shared/crypto', async (original) => ({
  ...(await original<typeof import('@/shared/crypto')>()),
  openMessage: (
    _store: unknown,
    _keyring: unknown,
    envelope: { fake: Fake },
  ): Promise<OpenedMessage> => {
    openings.count += 1
    return Promise.resolve({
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
    })
  },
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

interface SetupOptions {
  readonly contacts?: Map<string, ContactEntry>
  readonly failingSerial?: string
  readonly missingSerial?: string
  readonly keyring?: Keyring | undefined
  readonly history?: IMessagesApi['history']
}

function setup(pages: HistoryPage[], options: SetupOptions = {}) {
  const contacts = options.contacts ?? new Map<string, ContactEntry>()
  const failingSerial = options.failingSerial
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const cursors: unknown[] = []
  const serials: string[] = []
  const clock = {
    at: RECEIVED,
    now() {
      return this.at
    },
  }
  const api: IMessagesApi = {
    history:
      options.history ??
      ((_id, cursor) => {
        cursors.push(cursor)
        return Promise.resolve(pages.shift() ?? { items: [], next: null })
      }),
    certificate: (serial) =>
      (serials.push(serial), serial === failingSerial)
        ? Promise.reject(new Error('réseau'))
        : serial === options.missingSerial
          ? Promise.resolve(undefined)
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
    loadKeyring: () =>
      Promise.resolve('keyring' in options ? options.keyring : ({ userId: ME } as Keyring)),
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
      <ClockProvider clock={clock}>
        <KeyStoreProvider api={store}>
          <MessagesApiProvider api={api}>{children}</MessagesApiProvider>
        </KeyStoreProvider>
      </ClockProvider>
    </QueryClientProvider>
  )
  return { client, cursors, wrapper, contacts, serials, clock }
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
    const contacts = new Map([[BOB, known]])
    const { wrapper } = setup([{ items: [item(1)], next: null }], { contacts })
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.messages[0]?.status).toBe('key_changed')

    expect(result.current.messages[0]?.signerIkPublic).toEqual(BOB_IK)

    // L'acceptation (features/accept-key-change) écrit le registre ; l'entité rejuge l'émetteur.
    contacts.set(BOB, { ...known, ikPublic: BOB_IK, formerIkPublics: [known.ikPublic] })
    await result.current.rejudgeSender(BOB)

    await expect.poll(() => result.current.messages[0]?.status).toBe('verified')
  })

  it('A10 : un message en erreur (certificat illisible) reste pending sans bloquer les suivants', async () => {
    const broken = {
      ...item(1),
      envelope: { ...item(1).envelope, senderCertSerial: 'CASSECASSECASSECASSE00' },
    }
    const { wrapper } = setup([{ items: [broken, item(2)], next: null }], {
      failingSerial: 'CASSECASSECASSECASSE00',
    })

    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })

    await expect
      .poll(() => result.current.messages.map((message) => message.status))
      .toEqual(['pending', 'verified'])
  })

  it('ADR 0047 point 1, A06 : un message reçu n’ouvre que lui ; les messages déjà ouverts ne sont pas rouverts', async () => {
    const { client, wrapper } = setup([{ items: [item(1), item(2), item(3)], next: null }])
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect
      .poll(() => result.current.messages.filter((m) => m.status === 'verified'))
      .toHaveLength(3)
    const before = openings.count

    receiveRealtime(client, { conversationId: CONV, ...item(4) })

    await expect.poll(() => result.current.messages[3]?.status).toBe('verified')
    expect(openings.count - before).toBe(1)
  })

  it('7.7 étape 6 : un certificat introuvable (404) rend signature_invalid, sans redemande', async () => {
    const missing = 'MANQUEMANQUEMANQUE0000'
    const { wrapper, serials } = setup(
      [
        {
          items: [{ ...item(1), envelope: { ...item(1).envelope, senderCertSerial: missing } }],
          next: null,
        },
      ],
      { missingSerial: missing },
    )

    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })

    await expect.poll(() => result.current.messages[0]?.status).toBe('signature_invalid')
    expect(serials.filter((serial) => serial === missing)).toHaveLength(1)
  })

  it('AUTH-52, ADR 0046 décision 1 : une page passive ne lit pas un certificat inconnu ; la prochaine action le lit', async () => {
    const { client, wrapper, serials, clock } = setup([{ items: [item(1)], next: null }])
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.messages[0]?.status).toBe('verified')
    clock.at += 61_000
    const fresh = 'NOUVEAUNOUVEAUNOUVEAU0'

    receiveRealtime(client, {
      conversationId: CONV,
      ...item(2),
      envelope: { ...item(2).envelope, senderCertSerial: fresh },
    })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(result.current.messages[1]?.status).toBe('pending')
    expect(serials).not.toContain(fresh)
    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => result.current.messages[1]?.status).toBe('verified')
  })

  it('TRN-15 : un msg.new reçu pendant le premier chargement n’est pas perdu', async () => {
    let answer: (page: HistoryPage) => void = () => undefined
    const { client, wrapper } = setup([], {
      history: () => new Promise((resolve) => (answer = resolve)),
    })
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => client.getQueryState(messagesKey(CONV))?.fetchStatus).toBe('fetching')

    receiveRealtime(client, { conversationId: CONV, ...item(2) })
    answer({ items: [item(1)], next: null })

    await expect.poll(() => result.current.messages.map((m) => m.serverSeq)).toEqual([1, 2])
  })

  it('KEY-41 : changer de conversation retire aussitôt les textes de la précédente', async () => {
    const other = '0193a1b2-0000-7000-8000-0000000000dd'
    const { wrapper } = setup([
      { items: [item(1)], next: null },
      { items: [], next: null },
    ])
    const { result, rerender } = await renderHook(
      (props?: { view: OpenConversation }) => useConversationMessages(props?.view ?? VIEW, ME),
      { wrapper, initialProps: { view: VIEW } },
    )
    await expect.poll(() => result.current.messages[0]?.body).toBe('texte secret 1')

    await rerender({ view: { ...VIEW, id: other } })

    await expect.poll(() => result.current.messages).toEqual([])
  })

  it('A10 : sans trousseau sur l’appareil, rien ne s’ouvre (pending)', async () => {
    const { wrapper } = setup([{ items: [item(1)], next: null }], { keyring: undefined })

    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })

    await expect.poll(() => result.current.messages).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(result.current.messages[0]?.status).toBe('pending')
  })

  it('CNV-05 : deux demandes de page ancienne simultanées ne lisent qu’une page', async () => {
    const { cursors, wrapper } = setup([
      { items: [item(5)], next: 5 },
      { items: [item(4)], next: null },
    ])
    const { result } = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => result.current.hasOlder).toBe(true)

    await Promise.all([result.current.loadOlder(), result.current.loadOlder()])

    expect(cursors).toEqual([{}, { before: 5 }])
  })

  it('NR-02, KEY-41 : la conversation rouverte reconstruit chaque message depuis la seule enveloppe en cache', async () => {
    const { client, cursors, wrapper } = setup([{ items: [item(1)], next: null }])
    const first = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })
    await expect.poll(() => first.result.current.messages[0]?.body).toBe('texte secret 1')
    await first.unmount()
    expect(JSON.stringify(client.getQueryData(messagesKey(CONV)))).not.toContain('texte secret')

    const again = await renderHook(() => useConversationMessages(VIEW, ME), { wrapper })

    await expect.poll(() => again.result.current.messages[0]?.body).toBe('texte secret 1')
    expect(cursors).toEqual([{}])
  })
})
