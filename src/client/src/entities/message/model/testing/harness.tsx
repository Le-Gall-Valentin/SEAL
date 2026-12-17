import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { AuthorityApiProvider, type IAuthorityApi } from '@/entities/authority/@x/message'
import { KeyStoreProvider } from '@/entities/keyring/@x/message'
import { ClockProvider } from '@/shared/lib'
import type { ContactEntry, GroupHead, Keyring, KeyStore, ServedGroupOp } from '@/shared/crypto'
import type { HistoryPage, IMessagesApi, ReceiptView, StoredEnvelope } from '../../api/IMessagesApi'
import { MessagesApiProvider } from '../messagesPort'
import { BOB, type Fake, ME, RECEIVED } from './fakeOpen'

// Harnais des tests du moteur des messages (ADR 0047) : historique, certificats, trousseau et registre factices.

export function item(serverSeq: number, fake: Fake = { senderSeq: serverSeq }): StoredEnvelope {
  return {
    serverSeq,
    serverReceivedAt: RECEIVED,
    envelope: {
      messageId: `0193a1b2-0000-7000-8000-${String(serverSeq).padStart(12, '0')}`,
      senderCertSerial: 'EBESExQVFhcYGRobHB0eHw',
      fake,
    },
    // NR-03 : jeton factice, accepté par fakeVerifyTimestampToken sauf s'il est marqué `forged`.
    timestampToken: { forged: fake.forgedToken === true },
  }
}

export const PERIODS = [
  { userId: ME, joinedSeq: 0, leftSeq: null },
  { userId: BOB, joinedSeq: 0, leftSeq: null },
]

export interface SetupOptions {
  readonly contacts?: Map<string, ContactEntry>
  /** Lecture du registre, remplaçable pour la retarder ; par défaut, l'entrée courante de `contacts`. */
  readonly loadContact?: (
    userId: string,
    current: ContactEntry | undefined,
  ) => Promise<ContactEntry | undefined>
  readonly failingSerial?: string
  readonly missingSerial?: string
  readonly keyring?: Keyring | undefined
  readonly history?: IMessagesApi['history']
  /** GRP-12 : journal servi par GET /conversations/{id}/ops, par conversation. */
  readonly groupOps?: ReadonlyMap<string, readonly ServedGroupOp[]>
  /** GRP-13, ADR 0053 (décision 1) : têtes déjà retenues par le trousseau, par groupe. */
  readonly groupHeads?: ReadonlyMap<string, GroupHead>
  /** NR-05 : accusés servis par GET /messages/{id}/receipts, par message. */
  readonly receipts?: ReadonlyMap<string, readonly ReceiptView[]>
  /** KEY-13 : entrées de la liste de révocation servie. */
  readonly revoked?: readonly {
    readonly serial: string
    readonly revokedAt: number
    readonly reason: number
  }[]
}

export function setup(pages: HistoryPage[], options: SetupOptions = {}) {
  const contacts = options.contacts ?? new Map<string, ContactEntry>()
  const failingSerial = options.failingSerial
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const cursors: unknown[] = []
  const serials: string[] = []
  const receiptReads: string[] = []
  /** GRP-12 : lectures du journal, `conversationId:after`. */
  const opsReads: string[] = []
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
    receipts: (messageId) => {
      receiptReads.push(messageId)
      return Promise.resolve(options.receipts?.get(messageId) ?? [])
    },
    userKeys: () => Promise.reject(new Error('non attendu')),
    groupOps: (conversationId, after) => {
      opsReads.push(`${conversationId}:${String(after)}`)
      const items = (options.groupOps?.get(conversationId) ?? []).filter((op) => op.seq > after)
      return Promise.resolve({ items, next: null })
    },
  }
  const never = () => Promise.reject(new Error('non attendu'))
  const heads = new Map<string, GroupHead>(options.groupHeads ?? [])
  const store: KeyStore = {
    loadKeyring: () =>
      Promise.resolve('keyring' in options ? options.keyring : ({ userId: ME } as Keyring)),
    saveKeyring: never,
    loadCertificate: never,
    loadAuthority: () => Promise.resolve(new Uint8Array(32)),
    loadContact: (_ownerId, userId) =>
      options.loadContact?.(userId, contacts.get(userId)) ?? Promise.resolve(contacts.get(userId)),
    updateContact: (_ownerId, userId, change) => {
      const next = change(contacts.get(userId))
      contacts.set(userId, next)
      return Promise.resolve(next)
    },
    // ADR 0053 (décision 1) : les têtes retenues, comme le trousseau réel, sans jamais reculer.
    loadGroupHead: (_ownerId, conversationId) => Promise.resolve(heads.get(conversationId)),
    advanceGroupHead: (head) => {
      const current = heads.get(head.conversationId)
      if (current === undefined || head.seq > current.seq) {
        heads.set(head.conversationId, head)
      }
      return Promise.resolve()
    },
    close: () => undefined,
  }
  // KEY-13 : liste de révocation servie, émise à l'heure de l'horloge et valable une heure ; crue par fakeVerifyCrl.
  const crlReads = { count: 0 }
  const authority: IAuthorityApi = {
    fetchAuthority: never,
    fetchRevocationList: () => {
      crlReads.count += 1
      return Promise.resolve({
        issuedAt: clock.now(),
        nextUpdate: clock.now() + 3_600_000,
        revoked: options.revoked ?? [],
        signature: 'A'.repeat(86),
      })
    },
    fetchTreeHead: never,
    fetchInclusion: never,
    fetchConsistency: never,
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ClockProvider clock={clock}>
        <KeyStoreProvider api={store}>
          <AuthorityApiProvider api={authority}>
            <MessagesApiProvider api={api}>{children}</MessagesApiProvider>
          </AuthorityApiProvider>
        </KeyStoreProvider>
      </ClockProvider>
    </QueryClientProvider>
  )
  return {
    client,
    cursors,
    wrapper,
    contacts,
    serials,
    clock,
    crlReads,
    receiptReads,
    opsReads,
    groupHeads: heads,
  }
}
