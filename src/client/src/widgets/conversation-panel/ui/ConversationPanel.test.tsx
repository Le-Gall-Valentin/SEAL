import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { LanguageProvider } from '@/shared/i18n'
import type { Conversation } from '@/entities/conversation'
import type {
  ConversationMessages,
  GroupVerdict,
  MessageStatus,
  MessageView,
} from '@/entities/message'
import type { SendResult, SendTarget } from '@/features/send-message'
import { ClockProvider, isolate } from '@/shared/lib'
import { recordTyping, clearTyping } from '@/entities/conversation'
import { OfflineQueueProvider } from '@/features/send-message'
import { ConversationPanel } from './ConversationPanel'

// Le moteur des messages, l'envoi, l'acceptation d'une clé et le pointeur sont éprouvés dans leurs tranches ; ici, le
// panneau les assemble. Le fil factice se met à jour comme le vrai, par un abonnement.
const fake = vi.hoisted(() => {
  // GRP-12 : le journal du groupe, vérifié, de mêmes membres que sa vue (ADR 0051).
  const verdict = (value: GroupVerdict): GroupVerdict => value
  const journal = verdict({
    state: 'verified',
    group: {
      conversationId: 'g',
      seq: 3,
      opHash: 'A'.repeat(43),
      arrivals: new Map([
        ['u1', 1],
        ['me', 1],
        ['u2', 2],
        ['u3', 3],
      ]),
      admin: 'u1',
      name: 'Ski',
    },
    history: [],
  })

  const listeners = new Set<() => void>()
  let state: Record<string, unknown> = {}
  return {
    calls: [] as unknown[][],
    sends: [] as { target: unknown; body: string; resolve: (result: unknown) => void }[],
    accepts: [] as [string, Uint8Array][],
    pointer: [] as [unknown, number | null][],
    pendingKeys: new Map<string, Uint8Array>(),
    contactKeys: new Map<
      string,
      { status: 'verified' | 'unverified' | 'changed'; ikPublic: Uint8Array }
    >(),
    compares: [] as string[],
    pendingAsked: [] as string[][],
    receipts: new Map<string, 'delivered' | 'read'>(),
    journal,
    receiptSender: [] as unknown[][],
    observed: [] as [string, string | undefined][],
    typings: 0,
    get: () => state,
    set(next: Record<string, unknown>) {
      state = { ...state, ...next }
      listeners.forEach((listener) => {
        listener()
      })
    },
    reset(next: Record<string, unknown>) {
      state = next
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
})

/** GRP-12 : le journal vérifié par défaut, de mêmes membres que la vue du groupe. */
const VERIFIED = fake.journal

vi.mock('@/entities/message', async (original) => {
  const react = await import('react')
  return {
    ...(await original<typeof import('@/entities/message')>()),
    useConversationMessages: (...args: unknown[]) => {
      fake.calls.push(args)
      return react.useSyncExternalStore(fake.subscribe, fake.get)
    },
    useReceiptMarks: () => fake.receipts,
    useGroupJournal: () => fake.journal,
  }
})
vi.mock('@/features/send-receipts', async (original) => ({
  ...(await original<typeof import('@/features/send-receipts')>()),
  useReceiptSender: (...args: unknown[]) => {
    fake.receiptSender.push(args)
  },
}))
vi.mock('@/features/send-message', async (original) => {
  const real = await original<typeof import('@/features/send-message')>()
  return {
    ...real,
    // La cible reste calculée par la tranche, du journal de la doublure ; seul l'envoi est retenu.
    useConversationTarget: (_me: string, conversation: Conversation) => {
      const journal: GroupVerdict = fake.journal
      return {
        journal,
        ready: real.targetReady(conversation.type, journal),
        send: (body: string) =>
          new Promise((resolve) => {
            fake.sends.push({ target: real.targetOf(conversation, journal), body, resolve })
          }),
      }
    },
    useTypingSignal: () => () => {
      fake.typings += 1
    },
  }
})
vi.mock('@/features/accept-key-change', async (original) => ({
  ...(await original<typeof import('@/features/accept-key-change')>()),
  useAcceptKeyChange: () => (senderId: string, ik: Uint8Array) => {
    fake.accepts.push([senderId, ik])
    return Promise.resolve(true)
  },
}))
// NR-03 : l'export de la preuve a ses propres tests ; ici, le sceau seul (ADR 0061, décision 3).
vi.mock('@/features/export-proof', async (original) => ({
  ...(await original<typeof import('@/features/export-proof')>()),
  ExportProofButton: () => null,
}))
vi.mock('@/features/verify-key', async (original) => ({
  ...(await original<typeof import('@/features/verify-key')>()),
  useObservedContactKey: (owner: string, contactId: string | undefined) => {
    fake.observed.push([owner, contactId])
  },
}))
vi.mock('@/entities/contact', async (original) => ({
  ...(await original<typeof import('@/entities/contact')>()),
  usePendingKeyChanges: (_owner: string, userIds: readonly string[]) => {
    fake.pendingAsked.push([...userIds])
    // Comme le vrai crochet : seules les clés des comptes demandés.
    return new Map([...fake.pendingKeys].filter(([userId]) => userIds.includes(userId)))
  },
  useContactKeys: (_owner: string, userIds: readonly string[]) =>
    new Map([...fake.contactKeys].filter(([userId]) => userIds.includes(userId))),
}))
vi.mock('@/entities/conversation', async (original) => ({
  ...(await original<typeof import('@/entities/conversation')>()),
  useReadPointer: (conversation: unknown, upTo: number | null) => {
    fake.pointer.push([conversation, upTo])
  },
  useConversationReader: () => () => Promise.reject(new Error('non attendu')),
}))

const ME = 'me'
const member = (userId: string, username: string, displayName: string) => ({
  userId,
  username,
  displayName,
  role: 'MEMBER' as const,
  deleted: false,
})
const GROUP: Conversation = {
  id: 'g-1',
  type: 'GROUP',
  name: 'Équipe 8INF138',
  members: [
    member('u1', 'camille.t', 'Camille Tremblay'),
    member(ME, 'moi', 'Moi Même'),
    member('u2', 'mathis_b', 'Mathis Bouchard'),
    member('u3', 'ines.c', 'Inès Côté'),
  ],
  createdAt: new Date(0),
  lastServerSeq: 0,
  lastSenderSeq: 4,
  memberships: [],
  lastEnvelope: null,
  unreadCount: 0,
  left: false,
}
const DIRECT: Conversation = {
  ...GROUP,
  id: 'd-1',
  type: 'DIRECT',
  name: null,
  members: [member(ME, 'moi', 'Moi Même'), member('u2', 'mathis_b', 'Mathis Bouchard')],
}

const noop = () => undefined
/** Lundi 30 novembre 2026, 14 h, heure locale. */
const NOW = new Date(2026, 10, 30, 14, 0).getTime()

function view(
  serverSeq: number,
  senderId: string | null,
  body: string | null,
  status: MessageStatus = 'verified',
  extra: Partial<MessageView> = {},
): MessageView {
  return {
    messageId: `m${String(serverSeq)}`,
    serverSeq,
    serverReceivedAt: NOW - (100 - serverSeq) * 60_000,
    status,
    senderId,
    claimedSenderId: senderId,
    body,
    signerIkPublic: null,
    payloadHash: null,
    recipientIds: null,
    ...extra,
  }
}

function thread(overrides: Partial<ConversationMessages> = {}): Record<string, unknown> {
  return {
    messages: [],
    loading: false,
    failed: false,
    hasOlder: false,
    loadOlder: () => Promise.resolve(),
    reload: noop,
    rejudgeSender: () => Promise.resolve(),
    ...overrides,
  }
}

const clock = {
  shift: 0,
  now() {
    return NOW + this.shift
  },
}

function providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <ClockProvider clock={clock}>{children}</ClockProvider>
    </QueryClientProvider>
  )
}

function Panel({
  conversation,
  variant = 'large',
  securityOpen = false,
}: {
  readonly conversation: Conversation | null
  readonly variant?: 'large' | 'medium' | 'small'
  readonly securityOpen?: boolean
}) {
  return (
    <ConversationPanel
      me={ME}
      conversation={conversation}
      variant={variant}
      infoOpen={false}
      onToggleInfo={noop}
      securityOpen={securityOpen}
      onCompare={(userId) => {
        fake.compares.push(userId)
      }}
      onBack={noop}
      onNew={noop}
    />
  )
}

async function show(conversation: Conversation | null, client = new QueryClient()) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ClockProvider clock={clock}>
        <div className="flex h-dvh flex-col">{children}</div>
      </ClockProvider>
    </QueryClientProvider>
  )
  const screen = await render(<Panel conversation={conversation} />, { wrapper })
  return { screen, client }
}

const many = (from: number, count: number, earlier = 0) =>
  Array.from({ length: count }, (_, index) => {
    const message = view(
      from + index,
      index % 2 === 0 ? 'u1' : ME,
      `Message numéro ${String(from + index)}`,
    )
    return { ...message, serverReceivedAt: message.serverReceivedAt - earlier }
  })

/** Les messages plus anciens d'un autre jour : le séparateur « Aujourd’hui » reste au-dessus du lecteur. */
const DAY_MS = 24 * 3_600_000

function scroller(screen: Awaited<ReturnType<typeof show>>['screen']): HTMLElement {
  const log = screen.getByRole('log').element()
  const parent = log.parentElement
  if (parent === null) {
    throw new Error('fil sans défilement')
  }
  return parent
}

describe('widgets/conversation-panel : en-tête, fil et composeur (CNV-04, CNV-05, 7.7, GRP-05)', () => {
  beforeEach(async () => {
    fake.reset(thread())
    fake.calls.length = 0
    fake.sends.length = 0
    fake.accepts.length = 0
    fake.pointer.length = 0
    fake.typings = 0
    fake.receiptSender.length = 0
    fake.pendingKeys = new Map()
    fake.contactKeys = new Map()
    fake.compares.length = 0
    fake.observed.length = 0
    fake.journal = VERIFIED
    clock.shift = 0
    await page.viewport(1280, 800)
  })

  it('CNV-04, ADR 0017 : des prénoms écrits de droite à gauche restent isolés dans « … et vous »', async () => {
    const rtl: Conversation = {
      ...GROUP,
      members: [
        member(ME, 'moi', 'Moi Même'),
        member('u1', 'a.b', '\u05D0\u05D1\u05D2 X'),
        member('u2', 'c.d', '\u05D3\u05D4\u05D5'),
      ],
    }
    const screen = await render(
      <ConversationPanel
        me={ME}
        conversation={rtl}
        variant="large"
        infoOpen={false}
        onToggleInfo={noop}
        securityOpen={false}
        onCompare={noop}
        onBack={noop}
        onNew={noop}
      />,
      { wrapper: providers },
    )

    const subtitle = screen.getByText(/et vous$/u).element()
    expect(subtitle.textContent).toBe(
      '\u2068\u05D0\u05D1\u05D2\u2069, \u2068\u05D3\u05D4\u05D5\u2069 et vous',
    )
  })

  it('CNV-04, ACC-05 : en anglais, les membres se lisent « …, and you »', async () => {
    const screen = await render(
      <LanguageProvider language="en">
        <Panel conversation={GROUP} />
      </LanguageProvider>,
      { wrapper: providers },
    )

    await expect
      .element(
        screen.getByText(/^\u2068Camille\u2069, \u2068Mathis\u2069, \u2068Inès\u2069, and you$/u),
      )
      .toBeVisible()
  })

  it('CNV-04, constat 12 de l’audit fonctionnel : seul dans le groupe, le sous-titre dit « Vous », capitale comprise', async () => {
    fake.reset(thread({ messages: [] }))
    const { screen } = await show({ ...GROUP, members: [member(ME, 'moi', 'Moi Même')] })
    await expect.element(screen.getByText('Vous', { exact: true })).toBeVisible()
  })

  it('CNV-07, constat 12 de l’audit fonctionnel : un ancien membre ne lit que les membres restants, sans « et vous »', async () => {
    fake.reset(thread({ messages: [] }))
    const { screen } = await show({
      ...GROUP,
      left: true,
      members: [member('u1', 'camille.t', 'Camille Tremblay')],
    })
    await expect.element(screen.getByText(/^\u2068Camille\u2069$/u)).toBeVisible()
    expect(screen.getByText(/et vous/u).elements()).toHaveLength(0)
  })

  it('CNV-04, maquette Conv-Ordinateur : un groupe montre ses membres « … et vous » et le bouton d’infos', async () => {
    const onToggleInfo = vi.fn()
    const screen = await render(
      <ConversationPanel
        me={ME}
        conversation={GROUP}
        variant="large"
        infoOpen
        onToggleInfo={onToggleInfo}
        securityOpen={false}
        onCompare={noop}
        onBack={noop}
        onNew={noop}
      />,
      { wrapper: providers },
    )

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Équipe 8INF138' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(/^\u2068Camille\u2069, \u2068Mathis\u2069, \u2068Inès\u2069 et vous$/u),
      )
      .toBeVisible()
    const info = screen.getByRole('button', { name: 'Infos du groupe' })
    await expect.element(info).toHaveAttribute('aria-expanded', 'true')
    await info.click()
    expect(onToggleInfo).toHaveBeenCalledTimes(1)
    await expect.element(screen.getByRole('button', { name: 'Retour' })).not.toBeInTheDocument()
  })

  it('GRP-05 : fil vide, annonce de l’arrivée dans un groupe, et le composeur « Écrire dans Équipe 8INF138… »', async () => {
    const { screen } = await show(GROUP)

    await expect.element(screen.getByText('Aucun message')).toBeVisible()
    await expect
      .element(screen.getByText('Les messages de cette conversation apparaîtront ici.'))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Vous ne voyez que les messages envoyés depuis votre arrivée dans le groupe.',
        ),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('textbox', { name: /Écrire dans .*Équipe 8INF138.*…/ }))
      .toBeVisible()
  })

  it('KEY-52, ADR 0054 (décision 13) : une directe fait lire la clé de son contact dès l’ouverture ; un groupe, non', async () => {
    await show(DIRECT)
    expect(fake.observed.at(-1)).toEqual([ME, 'u2'])

    fake.observed.length = 0
    await show(GROUP)
    expect(fake.observed.at(-1)).toEqual([ME, undefined])
  })

  it('CNV-05, maquette Conv-Telephone-Fil : en directe, « Écrire à Mathis… »', async () => {
    const { screen } = await show(DIRECT)

    await expect
      .element(screen.getByRole('textbox', { name: /Écrire à .*Mathis.*…/ }))
      .toBeVisible()
  })

  it('ACC-07, ADR 0055 (décision 9), ADR 0061 (décision 8) : la directe d’un compte supprimé s’intitule « Compte supprimé », sans composeur', async () => {
    const { screen } = await show({
      ...DIRECT,
      members: [
        member(ME, 'moi', 'Moi Même'),
        { userId: 'u2', username: '', displayName: '', role: 'MEMBER', deleted: true },
      ],
    })

    await expect.element(screen.getByRole('heading', { name: 'Compte supprimé' })).toBeVisible()
    expect(screen.getByText('@', { exact: true }).elements()).toHaveLength(0)
    // ADR 0061 (décision 8) : relue sans composeur.
    await expect
      .element(screen.getByText('Cette conversation n’est plus disponible.'))
      .toBeVisible()
    expect(screen.getByRole('textbox').query()).toBeNull()
  })

  it('Maquette Etats : pendant la lecture du fil, son squelette ; en échec, « Réessayer » relit', async () => {
    const reload = vi.fn()
    fake.reset(thread({ loading: true }))
    const { screen } = await show(GROUP)
    await expect
      .element(screen.getByRole('img', { name: 'Fil de messages en cours de chargement' }))
      .toBeVisible()

    fake.set({ loading: false, failed: true, reload })
    await screen.getByRole('button', { name: 'Réessayer' }).click()

    expect(reload).toHaveBeenCalledOnce()
  })

  it('CNV-05, maquette Conv-Ordinateur : « Messages avec … » en journal, par jour et par auteur, l’auteur en tête de son groupe', async () => {
    fake.reset(
      thread({
        messages: [
          view(1, 'u3', 'Je finis les maquettes d’écrans d’ici jeudi.', 'verified', {
            serverReceivedAt: NOW - 24 * 3_600_000,
          }),
          view(2, 'u2', 'J’ai poussé la première version.'),
          view(3, 'u2', 'On part sur X25519 ?'),
          view(4, ME, 'Oui, et AES-256-GCM.'),
        ],
      }),
    )
    const { screen } = await show(GROUP)

    const log = screen.getByRole('log', { name: /Messages avec .*Équipe 8INF138/ })
    await expect.element(log).toHaveAttribute('aria-live', 'polite')
    await expect.element(log.getByText('Hier')).toBeVisible()
    await expect.element(log.getByText('Aujourd’hui')).toBeVisible()
    await expect.element(log.getByText('Inès Côté')).toBeVisible()
    await expect.element(log.getByText('Mathis Bouchard')).toBeVisible()
    expect(log.getByText('Mathis Bouchard').elements()).toHaveLength(1)
    await expect.element(log.getByText('Oui, et AES-256-GCM.')).toBeVisible()
    await expect.element(log.getByText('Moi Même')).not.toBeInTheDocument()
  })

  it('ACC-07, ADR 0055 (décision 14) : le message d’un ancien membre supprimé est signé « Compte supprimé »', async () => {
    fake.reset(
      thread({
        messages: [view(1, 'u9', 'Bonjour à tous.'), view(2, 'u8', 'Je pars bientôt.')],
      }),
    )
    const { screen } = await show({
      ...GROUP,
      memberships: [
        { userId: 'u9', joinedSeq: 0, leftSeq: 1, deleted: true },
        { userId: 'u8', joinedSeq: 0, leftSeq: 2, deleted: false },
      ],
    })

    const log = screen.getByRole('log', { name: /Messages avec .*Équipe 8INF138/ })
    await expect.element(log.getByText('Bonjour à tous.')).toBeVisible()
    expect(log.getByText('Compte supprimé', { exact: true }).elements()).toHaveLength(1)
  })

  it('ACC-07, ADR 0061 (décision 3) : un compte supprimé n’est jamais nommé par l’identifiant de son certificat', async () => {
    fake.reset(
      thread({
        messages: [view(1, 'u9', 'Bonjour à tous.', 'verified', { senderUsername: 'fantome' })],
      }),
    )
    const { screen } = await show({
      ...GROUP,
      memberships: [{ userId: 'u9', joinedSeq: 0, leftSeq: 1, deleted: true }],
    })

    const log = screen.getByRole('log', { name: /Messages avec .*Équipe 8INF138/ })
    await expect.element(log.getByText('Compte supprimé', { exact: true })).toBeVisible()
    await log.getByRole('button', { name: 'Signature vérifiée' }).click()
    await expect.element(screen.getByText('Message scellé')).toBeVisible()
    expect(screen.getByText(/fantome/).elements()).toHaveLength(0)
  })

  it('ADR 0061 (décision 3), CNV-07 : le message vérifié d’un ancien membre est signé « @identifiant » du certificat', async () => {
    fake.reset(
      thread({
        messages: [
          view(1, 'u7', 'Salut à tous, Carole ici', 'verified', { senderUsername: 'carole_audit' }),
        ],
      }),
    )
    const { screen } = await show({
      ...GROUP,
      memberships: [{ userId: 'u7', joinedSeq: 0, leftSeq: 1, deleted: false }],
    })

    const log = screen.getByRole('log', { name: /Messages avec .*Équipe 8INF138/ })
    await expect.element(log.getByText('@carole_audit', { exact: true })).toBeVisible()
    // Conv-Ordinateur : deux initiales tirées de l'identifiant, comme pour un ami.
    expect(log.getByText('CA', { exact: true }).elements()).toHaveLength(1)
    await log.getByRole('button', { name: 'Signature vérifiée' }).click()
    await expect.element(screen.getByText('Auteur authentifié · @carole_audit')).toBeVisible()
  })

  it('NR-04, maquette Conv-Ordinateur : son message lu porte « Lu », et le fil fait accuser jusqu’au pointeur', async () => {
    fake.receipts = new Map([['m2', 'read']])
    const messages = [view(1, 'u1', 'salut'), view(2, ME, 'bonjour')]
    fake.reset(thread({ messages }))

    const screen = await render(<Panel conversation={GROUP} variant="large" />, {
      wrapper: providers,
    })

    await expect.element(screen.getByRole('img', { name: 'Lu' })).toBeVisible()
    expect(fake.receiptSender.at(-1)).toEqual([GROUP.id, messages, ME, 2])
    fake.receipts = new Map()
  })

  it.each([
    ['large', '8px 24px 20px'],
    ['medium', '8px 16px 16px'],
    ['small', '8px 14px 14px'],
  ] as const)('Maquettes Conv-* : marges du fil en %s', async (variant, padding) => {
    fake.reset(thread({ messages: [view(1, 'u1', 'a')] }))
    const screen = await render(<Panel conversation={GROUP} variant={variant} />, {
      wrapper: providers,
    })

    expect(getComputedStyle(screen.getByRole('log').element()).padding).toBe(padding)
  })

  it.each([
    ['large', '14px', '18px', 'min(80%, 544px)'],
    ['medium', '12px', '18px', '82%'],
    ['small', '10px', '16px', '82%'],
  ] as const)(
    'Maquettes Conv-* : en %s, marge des groupes, séparateur de jour et largeur des bulles',
    async (variant, group, day, width) => {
      fake.reset(thread({ messages: [view(1, 'u1', 'a')] }))
      const screen = await render(<Panel conversation={GROUP} variant={variant} />, {
        wrapper: providers,
      })

      const log = screen.getByRole('log').element()
      const [separator, first] = [...log.querySelectorAll(':scope > li')].slice(-2)
      expect(separator === undefined ? null : getComputedStyle(separator).marginTop).toBe(day)
      expect(first === undefined ? null : getComputedStyle(first).marginTop).toBe(group)
      const column = first?.querySelector(':scope > div')
      expect(
        column === null || column === undefined ? null : getComputedStyle(column).maxWidth,
      ).toBe(width)
    },
  )

  it('Maquette Conv-Telephone-Fil : sur téléphone, le bloc rouge occupe jusqu’à 88 % du fil', async () => {
    fake.reset(thread({ messages: [view(1, null, null, 'signature_invalid')] }))
    const screen = await render(<Panel conversation={GROUP} variant="small" />, {
      wrapper: providers,
    })

    const box = screen.getByRole('group', { name: 'Signature invalide — contenu masqué' }).element()
    const column = box.parentElement
    expect(column === null ? null : getComputedStyle(column).maxWidth).toBe('88%')
    expect(getComputedStyle(box).maxWidth).toBe('100%')
  })

  it('KEY-51 : un message à la clé modifiée porte l’alerte ; « Accepter » passe l’IK montrée', async () => {
    const shown = new Uint8Array(32).fill(9)
    fake.reset(
      thread({
        messages: [
          view(1, 'u1', 'Rappel : remise du rapport le 22 décembre.', 'key_changed', {
            signerIkPublic: shown,
            payloadHash: null,
            recipientIds: null,
          }),
        ],
      }),
    )
    fake.pendingKeys = new Map([['u1', shown]])
    const { screen } = await show(GROUP)

    const notice = screen.getByText(/La clé de .*Camille.* a changé/)
    await expect.element(notice).toBeVisible()
    await screen.getByRole('button', { name: 'Accepter' }).click()

    expect(fake.accepts).toEqual([['u1', shown]])
  })

  it('ACC-07, ADR 0061 (décision 13) : la directe d’un compte supprimé n’offre aucune action de clé, même une clé en attente', async () => {
    const shown = new Uint8Array(32).fill(9)
    fake.reset(
      thread({
        messages: [view(1, 'u2', 'Avant la suppression', 'key_changed', { signerIkPublic: shown })],
      }),
    )
    fake.pendingKeys = new Map([['u2', shown]])
    const { screen } = await show({
      ...DIRECT,
      members: [
        member(ME, 'moi', 'Moi Même'),
        { userId: 'u2', username: '', displayName: '', role: 'MEMBER', deleted: true },
      ],
    })

    await expect.element(screen.getByText('Avant la suppression')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Accepter' }).elements()).toHaveLength(0)
    expect(screen.getByRole('button', { name: /Comparer les empreintes/ }).elements()).toHaveLength(
      0,
    )
    expect(screen.getByText(/a réinitialisé son identité/).elements()).toHaveLength(0)
    expect(fake.observed.some(([, contact]) => contact === 'u2')).toBe(false)
  })

  it('KEY-51, ADR 0048 décision 11 : plusieurs messages à la nouvelle clé d’un contact, une seule pastille et un seul « Accepter », pour le dernier', async () => {
    const older = new Uint8Array(32).fill(8)
    const latest = new Uint8Array(32).fill(9)
    fake.reset(
      thread({
        messages: [
          view(1, 'u1', 'Premier', 'key_changed', { signerIkPublic: older }),
          view(2, 'u1', 'Second', 'key_changed', { signerIkPublic: latest }),
        ],
      }),
    )
    fake.pendingKeys = new Map([['u1', latest]])
    const { screen } = await show(GROUP)

    await expect.element(screen.getByText('Second')).toBeVisible()
    expect(screen.getByText(/La clé de .*Camille.* a changé/).elements()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Accepter' }).elements()).toHaveLength(1)
    await screen.getByRole('button', { name: 'Accepter' }).click()

    expect(fake.accepts).toEqual([['u1', latest]])
  })

  it('KEY-51 : deux réinitialisations, « Accepter » sous le dernier message signé par la clé en attente', async () => {
    const older = new Uint8Array(32).fill(8)
    const latest = new Uint8Array(32).fill(9)
    fake.reset(
      thread({
        messages: [
          view(1, 'u1', 'Premier', 'key_changed', { signerIkPublic: older }),
          view(2, 'u1', 'Second', 'key_changed', { signerIkPublic: latest }),
        ],
      }),
    )
    fake.pendingKeys = new Map([['u1', older]])
    const { screen } = await show(GROUP)

    await expect.element(screen.getByText('Second')).toBeVisible()
    await screen.getByRole('button', { name: 'Accepter' }).click()

    expect(fake.accepts).toEqual([['u1', older]])
  })

  it('KEY-51, ADR 0048 décision 11, maquette Conv-Ordinateur : un membre dont la clé attend, le bandeau en tête du fil', async () => {
    fake.pendingKeys = new Map([['u1', new Uint8Array(32).fill(9)]])
    const { screen } = await show(GROUP)

    const alert = screen.getByRole('alert')
    await expect.element(alert).toBeVisible()
    expect(alert.element().textContent.replace(/[\u2068\u2069]/g, '')).toBe(
      'Camille a réinitialisé son identité : sa clé a changé. Ses messages portent un sceau ambre tant que vous n’avez pas vérifié ou accepté sa nouvelle clé.Comparer les empreintes',
    )
    await alert.getByRole('button', { name: 'Comparer les empreintes' }).click()
    expect(fake.compares).toEqual(['u1'])
  })

  it('KEY-52, maquette Etats-Securite : « Comparer les empreintes » du message à la clé modifiée ouvre la comparaison', async () => {
    const shown = new Uint8Array(32).fill(9)
    fake.reset(
      thread({ messages: [view(1, 'u2', 'Bonjour', 'key_changed', { signerIkPublic: shown })] }),
    )
    fake.pendingKeys = new Map([['u2', shown]])
    const { screen } = await show(DIRECT)

    await expect.element(screen.getByText('Bonjour')).toBeVisible()
    await screen.getByRole('log').getByRole('button', { name: 'Comparer les empreintes' }).click()

    expect(fake.compares).toEqual(['u2'])
    expect(fake.accepts).toEqual([])
  })

  it.each([
    ['unverified', 'Clé non vérifiée', 'Clé de ⁨Mathis⁩ non vérifiée — comparer les empreintes'],
    ['verified', 'Clé vérifiée', 'Clé de ⁨Mathis⁩ vérifiée — comparer les empreintes'],
    ['changed', 'Clé modifiée', 'Clé de ⁨Mathis⁩ modifiée — comparer les empreintes'],
  ] as const)(
    'KEY-52, maquettes Conv-Telephone-Fil et Securite-Ordinateur : la pastille de clé d’une directe (%s)',
    async (status, text, label) => {
      fake.contactKeys = new Map([['u2', { status, ikPublic: new Uint8Array(32).fill(4) }]])
      const { screen } = await show(DIRECT)

      const pill = screen.getByRole('button', { name: label })
      await expect.element(pill).toHaveTextContent(text)
      await expect.element(pill).toHaveAttribute('aria-expanded', 'false')
      await pill.click()

      expect(fake.compares).toEqual(['u2'])
    },
  )

  it('KEY-52 : la pastille d’une directe montre le motif de 16 px de la clé, sauf modifiée', async () => {
    fake.contactKeys = new Map([
      ['u2', { status: 'unverified', ikPublic: new Uint8Array(32).fill(4) }],
    ])
    const { screen } = await show(DIRECT)

    const pill = screen.getByRole('button', { name: /non vérifiée/ })
    await expect.element(pill.getByRole('img', { name: /^Motif de la clé / })).toBeVisible()
  })

  it('KEY-52 : panneau ouvert, la pastille l’annonce (aria-expanded)', async () => {
    fake.contactKeys = new Map([
      ['u2', { status: 'verified', ikPublic: new Uint8Array(32).fill(4) }],
    ])
    const screen = await render(<Panel conversation={DIRECT} securityOpen />, {
      wrapper: providers,
    })

    await expect
      .element(screen.getByRole('button', { name: /comparer les empreintes/ }))
      .toHaveAttribute('aria-expanded', 'true')
  })

  it('KEY-52, échec fermé : sans clé connue du contact, aucune pastille', async () => {
    const { screen } = await show(DIRECT)

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Mathis Bouchard' }))
      .toBeVisible()
    expect(screen.getByRole('button', { name: /comparer les empreintes/ }).query()).toBeNull()
  })

  it('KEY-52, maquette Conv-Ordinateur : en groupe, « Clé modifiée » pour un membre dont la clé attend, sinon rien', async () => {
    fake.contactKeys = new Map([
      ['u2', { status: 'verified', ikPublic: new Uint8Array(32).fill(4) }],
      ['u3', { status: 'changed', ikPublic: new Uint8Array(32).fill(5) }],
    ])
    const { screen } = await show(GROUP)

    const pill = screen.getByRole('button', {
      name: 'Clé de ⁨Inès⁩ modifiée — comparer les empreintes',
    })
    await expect.element(pill).toHaveTextContent('Clé modifiée')
    await pill.click()
    expect(fake.compares).toEqual(['u3'])
  })

  it('KEY-52 : un groupe sans clé modifiée n’a pas de pastille', async () => {
    fake.contactKeys = new Map([
      ['u2', { status: 'unverified', ikPublic: new Uint8Array(32).fill(4) }],
    ])
    const { screen } = await show(GROUP)

    await expect.element(screen.getByRole('button', { name: 'Infos du groupe' })).toBeVisible()
    expect(screen.getByRole('button', { name: /comparer les empreintes/ }).query()).toBeNull()
  })

  it('CNV-08 : le pointeur avance jusqu’au dernier message jugé, pas au-delà d’un message en attente', async () => {
    fake.reset(
      thread({
        messages: [view(1, 'u1', 'a'), view(2, 'u1', 'b'), view(3, null, null, 'pending')],
      }),
    )
    await show(GROUP)

    await expect.poll(() => fake.pointer.at(-1)?.[1]).toBe(2)
    expect((fake.pointer.at(-1)?.[0] as Conversation | undefined)?.id).toBe(GROUP.id)
  })

  it('CNV-05 : le fil s’ouvre en bas ; remonter en haut charge la page précédente sans sauter', async () => {
    const loadOlder = vi.fn(() => {
      fake.set({ messages: [...many(1, 30, DAY_MS), ...many(31, 40)], hasOlder: false })
      return Promise.resolve()
    })
    fake.reset(thread({ messages: many(31, 40), hasOlder: true, loadOlder }))
    const { screen } = await show(GROUP)
    const box = scroller(screen)
    expect(box.scrollHeight).toBeGreaterThan(box.clientHeight)
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
    const anchor = screen.getByText('Message numéro 31', { exact: true }).element()
    const offsetOf = () => anchor.getBoundingClientRect().top - box.getBoundingClientRect().top

    box.scrollTop = 0
    const before = offsetOf()
    box.dispatchEvent(new Event('scroll'))

    await expect.poll(() => loadOlder.mock.calls.length).toBe(1)
    await expect.element(screen.getByText('Message numéro 1', { exact: true })).toBeInTheDocument()
    expect(Math.abs(offsetOf() - before)).toBeLessThan(2)
  })

  it('CNV-05 : un message reçu suit le bas ; remonté, le lecteur reste en place', async () => {
    fake.reset(thread({ messages: many(1, 40) }))
    const { screen } = await show(GROUP)
    const box = scroller(screen)
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)

    fake.set({ messages: many(1, 41) })
    await expect.element(screen.getByText('Message numéro 41', { exact: true })).toBeInTheDocument()
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)

    box.scrollTop = 100
    box.dispatchEvent(new Event('scroll'))
    // Un message d'un autre membre : le sien ramènerait en bas.
    fake.set({ messages: [...many(1, 41), view(42, 'u1', 'Message numéro 42')] })
    await expect.element(screen.getByText('Message numéro 42', { exact: true })).toBeInTheDocument()
    expect(box.scrollTop).toBe(100)
  })

  it('AUTH-52 : un fil trop court relit la page précédente sous la garde d’activité seulement', async () => {
    let fail = true
    const loadOlder = vi.fn(() => (fail ? Promise.reject(new Error('réseau')) : Promise.resolve()))
    fake.reset(thread({ messages: many(1, 2), hasOlder: true, loadOlder }))
    await show(GROUP)
    await expect.poll(() => loadOlder.mock.calls.length).toBe(1)
    clock.shift = 61_000
    fail = false

    fake.set({ messages: many(1, 3) })
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(loadOlder).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => loadOlder.mock.calls.length).toBe(2)
  })

  it('WCAG 4.1.3 : le journal est occupé pendant la lecture d’une page ancienne', async () => {
    let done: () => void = () => undefined
    const loadOlder = vi.fn(() => new Promise<void>((resolve) => (done = resolve)))
    fake.reset(thread({ messages: many(1, 2), hasOlder: true, loadOlder }))
    const { screen } = await show(GROUP)

    await expect.element(screen.getByRole('log')).toHaveAttribute('aria-busy', 'true')
    done()
    await expect.element(screen.getByRole('log')).toHaveAttribute('aria-busy', 'false')
  })

  it('CNV-05 : son propre message ramène en bas, même remonté', async () => {
    fake.reset(thread({ messages: many(1, 40) }))
    const { screen } = await show(GROUP)
    const box = scroller(screen)
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
    box.scrollTop = 100
    box.dispatchEvent(new Event('scroll'))

    fake.set({ messages: [...many(1, 40), view(41, ME, 'Le mien')] })

    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
  })

  it('CNV-05 : en bas, le fil y reste quand la zone rétrécit', async () => {
    fake.reset(thread({ messages: many(1, 40) }))
    const { screen } = await show(GROUP)
    const box = scroller(screen)
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)

    await page.viewport(1280, 500)

    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
  })

  it('CNV-05 : après le squelette, le fil en bas y reste quand la zone rétrécit', async () => {
    fake.reset(thread({ loading: true }))
    const { screen } = await show(GROUP)
    fake.set({ loading: false, messages: many(1, 40) })
    await expect.element(screen.getByRole('log')).toBeInTheDocument()
    const box = scroller(screen)
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)

    await page.viewport(1280, 500)

    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
  })

  it('CNV-05 : son propre message, en attente puis vérifié, ramène en bas', async () => {
    fake.reset(thread({ messages: many(1, 40) }))
    const { screen } = await show(GROUP)
    const box = scroller(screen)
    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
    box.scrollTop = 100
    box.dispatchEvent(new Event('scroll'))

    fake.set({ messages: [...many(1, 40), view(41, null, null, 'pending')] })
    await expect.poll(() => box.scrollTop).toBe(100)
    fake.set({ messages: [...many(1, 40), view(41, ME, 'Le mien')] })

    await expect.poll(() => box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(2)
  })

  it('GRP-13, ADR 0051 (décision 11) : un groupe à l’intégrité compromise l’annonce en tête du fil et bloque l’envoi', async () => {
    fake.journal = { state: 'compromised', reason: 'server_list' }
    const { screen } = await show(GROUP)

    await expect.element(screen.getByText('Intégrité du groupe compromise')).toBeVisible()
    await expect
      .element(
        screen.getByText(
          'La liste des membres ne correspond pas au journal signé du groupe. L’envoi est bloqué pour protéger vos messages.',
        ),
      )
      .toBeVisible()
    await expect.element(screen.getByRole('textbox')).toBeDisabled()
    await expect
      .element(screen.getByRole('textbox'))
      .toHaveAttribute('placeholder', 'Envoi bloqué : intégrité du groupe compromise')
  })

  it('ADR 0053 décision 2 : pendant une relecture, le journal cru juge toujours l’étape 8 du fil', async () => {
    const verified = VERIFIED.state === 'verified' ? VERIFIED.group : null
    const history = verified === null ? [] : [verified]
    fake.journal = { state: 'pending', history }
    await show(GROUP)

    const view = fake.calls.at(-1)?.[0] as { group?: { history: unknown } } | undefined
    expect(view?.group?.history).toBe(history)
  })

  it('ADR 0052 décision 3 : une clé d’acteur changée dans le journal bloque l’envoi jusqu’à son acceptation', async () => {
    fake.journal = { state: 'key_changed', userId: 'u1' }
    const { screen } = await show(GROUP)

    await expect.element(screen.getByRole('textbox')).toBeDisabled()
    await expect
      .element(screen.getByRole('textbox'))
      .toHaveAttribute(
        'placeholder',
        `La clé de ${isolate('Camille')} a changé : acceptez-la avant d’écrire.`,
      )
  })

  it('ADR 0052 décision 3 : l’alerte de changement de clé vaut aussi pour un acteur du journal qui n’est plus membre', async () => {
    fake.journal = { state: 'key_changed', userId: 'u9' }
    await show(GROUP)

    await expect.poll(() => fake.pendingAsked.some((ids) => ids.includes('u9'))).toBe(true)
  })

  it('7.5, GRP-12 : le composeur envoie le texte aux membres du journal vérifié, avec son groupSeq', async () => {
    const { screen } = await show(GROUP)

    await userEvent.fill(screen.getByRole('textbox'), 'Bonjour')
    await userEvent.keyboard('{Enter}')

    await expect.poll(() => fake.sends.length).toBe(1)
    const sent = fake.sends[0]
    expect(sent?.body).toBe('Bonjour')
    expect(sent?.target).toEqual({
      id: GROUP.id,
      type: 'GROUP',
      memberIds: ['u1', ME, 'u2', 'u3'],
      lastSenderSeq: 4,
      groupSeq: 3,
    } satisfies SendTarget)
  })

  it('CNV-09, maquette Conv-Ordinateur : « Inès écrit » au bas du fil, avec son avatar ; son message efface la bulle', async () => {
    fake.set(thread({ messages: [view(1, 'u1', 'Salut')] }))
    const { screen, client } = await show(GROUP)
    await expect.element(screen.getByText('Salut')).toBeVisible()

    recordTyping(client, GROUP.id, 'u3', clock.now())
    recordTyping(client, GROUP.id, 'inconnu', clock.now())
    const bubble = screen.getByRole('img', { name: `${isolate('Inès')} écrit` })
    await expect.element(bubble).toBeVisible()
    expect(
      screen.getByRole('log').element().querySelectorAll('[role="img"][aria-label$="écrit"]'),
    ).toHaveLength(1)
    await expect.element(screen.getByText('IC')).toBeVisible()

    clearTyping(client, GROUP.id, 'u3')
    await expect.element(bubble).not.toBeInTheDocument()
  })

  it('CNV-09 : dans une directe, la bulle sans avatar ; une conversation vide la montre aussi', async () => {
    const { screen, client } = await show(DIRECT)
    recordTyping(client, DIRECT.id, 'u2', clock.now())
    const bubble = screen.getByRole('img', { name: `${isolate('Mathis')} écrit` })
    await expect.element(bubble).toBeVisible()
    // Pas d'avatar devant la bulle : la rangée ne porte qu'elle.
    expect(bubble.element().closest('li')?.children).toHaveLength(1)
  })

  it('CNV-09 : saisir dans le composeur signale la frappe', async () => {
    const { screen } = await show(DIRECT)
    await userEvent.type(screen.getByRole('textbox'), 'Sa')
    expect(fake.typings).toBe(2)
  })

  it('MSG-10, maquette Etats-Securite : hors ligne, le message attend « En attente » au bas du fil, le champ vidé, rien d’envoyé', async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        <ClockProvider clock={clock}>
          <OfflineQueueProvider connection="cut">{children}</OfflineQueueProvider>
        </ClockProvider>
      </QueryClientProvider>
    )
    const screen = await render(<Panel conversation={DIRECT} />, { wrapper })

    await userEvent.fill(screen.getByRole('textbox'), 'J’arrive dans dix minutes.')
    await userEvent.keyboard('{Enter}')

    await expect.element(screen.getByText('J’arrive dans dix minutes.')).toBeVisible()
    await expect.element(screen.getByText('En attente')).toBeVisible()
    await expect.element(screen.getByRole('textbox')).toHaveValue('')
    expect(fake.sends).toEqual([])
  })

  it('CNV-07, ADR 0061 (décision 14) : groupe quitté, journal pas encore vérifié, rien sous le fil', async () => {
    fake.journal = { state: 'pending' }
    fake.set(thread({ messages: [view(1, 'u1', 'Avant le départ')] }))
    const { screen } = await show({ ...GROUP, left: true })

    await expect.element(screen.getByText('Avant le départ')).toBeVisible()
    expect(screen.getByText(/Vous avez quitté ce groupe/).elements()).toHaveLength(0)
    expect(screen.getByText(/Vous avez été retiré de ce groupe/).elements()).toHaveLength(0)
    expect(screen.getByRole('textbox').query()).toBeNull()
  })

  it('CNV-07, ADR 0056 (décision 9) : un groupe quitté se relit, sans composeur, ni pointeur de lecture, ni accusé', async () => {
    fake.set(thread({ messages: [view(1, 'u1', 'Avant le départ')] }))
    const { screen } = await show({ ...GROUP, left: true, unreadCount: 2 })

    await expect.element(screen.getByText('Avant le départ')).toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Vous avez quitté ce groupe. Vous pouvez relire les messages d’avant votre départ.',
        ),
      )
      .toBeVisible()
    expect(screen.getByRole('textbox').query()).toBeNull()
    expect(fake.pointer.every(([conversation]) => conversation === null)).toBe(true)
    expect(
      fake.receiptSender.every((args) => (args[1] as unknown[]).length === 0 && args[3] === null),
    ).toBe(true)
  })

  it('CNV-07, ADR 0061 (décision 7) : un membre retiré par l’administrateur lit « Vous avez été retiré de ce groupe »', async () => {
    const before = { conversationId: 'g', seq: 1, opHash: 'A'.repeat(43), admin: 'u1', name: 'Ski' }
    fake.journal = {
      state: 'verified',
      group: { ...before, seq: 2, arrivals: new Map([['u1', 1]]), removed: ME },
      history: [
        {
          ...before,
          arrivals: new Map([
            ['u1', 1],
            [ME, 1],
          ]),
        },
        { ...before, seq: 2, arrivals: new Map([['u1', 1]]), removed: ME },
      ],
    }
    fake.set(thread({ messages: [view(1, 'u1', 'Avant le retrait')] }))
    const { screen } = await show({ ...GROUP, left: true })

    await expect
      .element(
        screen.getByText(
          'Vous avez été retiré de ce groupe. Vous pouvez relire les messages d’avant votre départ.',
        ),
      )
      .toBeVisible()
    expect(screen.getByRole('textbox').query()).toBeNull()
  })

  it('Review Focus 4 : changer de conversation pendant un envoi n’affiche ni le texte ni l’erreur dans l’autre', async () => {
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ClockProvider clock={clock}>{children}</ClockProvider>
      </QueryClientProvider>
    )
    const screen = await render(<Panel conversation={GROUP} />, { wrapper })
    await userEvent.fill(screen.getByRole('textbox'), 'Pour le groupe')
    await userEvent.keyboard('{Enter}')
    await expect.poll(() => fake.sends.length).toBe(1)

    await screen.rerender(<Panel conversation={DIRECT} />)
    fake.sends[0]?.resolve({ ok: false, reason: 'network' } satisfies SendResult)
    await new Promise((resolve) => setTimeout(resolve, 100))

    await expect.element(screen.getByRole('textbox', { name: /Écrire à/ })).toHaveValue('')
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('ADR 0046 décision 10 : des périodes à relire font relire la vue, sous la garde d’activité', async () => {
    const client = new QueryClient()
    let reads = 0
    function Observer() {
      useQuery({
        queryKey: ['conversations', 'detail', GROUP.id],
        queryFn: () => ((reads += 1), GROUP),
        staleTime: Number.POSITIVE_INFINITY,
      })
      return null
    }
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ClockProvider clock={clock}>
          <Observer />
          {children}
        </ClockProvider>
      </QueryClientProvider>
    )
    await render(<Panel conversation={GROUP} />, { wrapper })
    await expect.poll(() => reads).toBe(1)
    const onPeriodsStale = fake.calls.at(-1)?.[2] as () => void
    clock.shift = 61_000

    onPeriodsStale()
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(reads).toBe(1)

    window.dispatchEvent(new PointerEvent('pointerdown'))
    await expect.poll(() => reads).toBe(2)
  })

  it('CNV-04, maquette Conv-Telephone-Fil : une directe montre l’identifiant, « Retour » sur téléphone, sans annonce ni infos', async () => {
    const onBack = vi.fn()
    const screen = await render(
      <ConversationPanel
        me={ME}
        conversation={DIRECT}
        variant="small"
        infoOpen={false}
        onToggleInfo={noop}
        securityOpen={false}
        onCompare={noop}
        onBack={onBack}
        onNew={noop}
      />,
      { wrapper: providers },
    )

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Mathis Bouchard' }))
      .toBeVisible()
    await expect.element(screen.getByText('@mathis_b')).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Infos du groupe' }))
      .not.toBeInTheDocument()
    await expect
      .element(
        screen.getByText(
          'Vous ne voyez que les messages envoyés depuis votre arrivée dans le groupe.',
        ),
      )
      .not.toBeInTheDocument()
    await screen.getByRole('button', { name: 'Retour' }).click()
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('CNV-04, maquette Etats : sans conversation choisie, « Vos conversations sont scellées » propose d’en commencer une', async () => {
    const onNew = vi.fn()
    const screen = await render(
      <ConversationPanel
        me={ME}
        conversation={null}
        variant="large"
        infoOpen={false}
        onToggleInfo={noop}
        securityOpen={false}
        onCompare={noop}
        onBack={noop}
        onNew={onNew}
      />,
      { wrapper: providers },
    )

    await expect
      .element(screen.getByRole('heading', { name: 'Vos conversations sont scellées' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText('Choisissez une conversation, ou commencez-en une nouvelle avec un ami.'),
      )
      .toBeVisible()
    await screen.getByRole('button', { name: 'Nouvelle conversation' }).click()
    expect(onNew).toHaveBeenCalledTimes(1)
  })
})
