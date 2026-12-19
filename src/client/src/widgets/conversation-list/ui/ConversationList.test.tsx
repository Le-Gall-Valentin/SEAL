import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  type Conversation,
  ConversationsApiProvider,
  type IConversationsApi,
} from '@/entities/conversation'
import type { MessageStatus, MessageView } from '@/entities/message'
import { recordTyping } from '@/entities/conversation'
import { ClockProvider, isolate } from '@/shared/lib'
import { ConversationList } from './ConversationList'

// CNV-04 : les aperçus viennent du moteur de l'entité message, éprouvé dans sa tranche ; ici, ce qu'il rend.
const previews = vi.hoisted(() => ({ map: new Map<string, unknown>() }))
const accused = vi.hoisted(() => ({ calls: [] as unknown[][] }))
vi.mock('@/entities/message', async (original) => ({
  ...(await original<typeof import('@/entities/message')>()),
  useConversationPreviews: () => previews.map,
}))

// NR-04 : l'envoi des accusés est éprouvé dans features/send-receipts ; ici, la liste lui confie ses aperçus.
vi.mock('@/features/send-receipts', () => ({
  usePreviewReceipts: (...args: unknown[]) => {
    accused.calls.push(args)
  },
}))

/** Lundi 30 novembre 2026, 14 h, heure locale. */
const NOW = new Date(2026, 10, 30, 14, 0).getTime()

function preview(status: MessageStatus, senderId: string | null, body: string | null): MessageView {
  return {
    messageId: 'm',
    serverSeq: 1,
    serverReceivedAt: NOW - 25 * 60_000,
    status,
    senderId,
    claimedSenderId: senderId,
    body,
    signerIkPublic: null,
    payloadHash: null,
    recipientIds: null,
  }
}

const envelope = (minutesAgo: number) => ({
  serverSeq: 1,
  serverReceivedAt: NOW - minutesAgo * 60_000,
  envelope: {},
})

const ME = 'me'
const member = (userId: string, username: string, displayName: string) => ({
  userId,
  username,
  displayName,
  role: 'MEMBER' as const,
  deleted: false,
})
const SKI: Conversation = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  type: 'GROUP',
  name: 'Ski du dimanche',
  members: [member(ME, 'moi', 'Moi'), member('u1', 'camille.t', 'Camille Tremblay')],
  createdAt: new Date('2026-11-20T00:00:00Z'),
  lastServerSeq: 0,
  lastSenderSeq: null,
  memberships: [],
  lastEnvelope: null,
  unreadCount: 0,
  left: false,
}
const MATHIS: Conversation = {
  id: '0193a1b2-0000-7000-8000-000000000002',
  type: 'DIRECT',
  name: null,
  members: [member(ME, 'moi', 'Moi'), member('u2', 'mathis_b', 'Mathis Bouchard')],
  createdAt: new Date('2026-11-23T00:00:00Z'),
  lastServerSeq: 0,
  lastSenderSeq: null,
  memberships: [],
  lastEnvelope: null,
  unreadCount: 0,
  left: false,
}

async function show(
  list: IConversationsApi['list'],
  props: Partial<{
    variant: 'large' | 'medium' | 'small'
    selectedId: string | null
    onNew: () => void
    client: QueryClient
  }> = {},
) {
  const client = props.client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const api: IConversationsApi = { list, get: () => Promise.reject(new Error('non attendu')) }
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ClockProvider clock={{ now: () => NOW }}>
        <ConversationsApiProvider api={api}>{children}</ConversationsApiProvider>
      </ClockProvider>
    </QueryClientProvider>
  )
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <Wrapper>
            <ConversationList
              me={ME}
              selectedId={props.selectedId ?? null}
              onNew={props.onNew ?? (() => undefined)}
              variant={props.variant ?? 'large'}
            />
          </Wrapper>
        ),
      },
    ],
    { initialEntries: ['/'] },
  )
  return render(<RouterProvider router={router} />)
}

const both: IConversationsApi['list'] = () => Promise.resolve({ items: [SKI, MATHIS], next: null })

describe('widgets/conversation-list : liste des conversations (CNV-04, CNV-10, maquette Conv-Ordinateur)', () => {
  beforeEach(() => {
    previews.map = new Map()
  })

  it('CNV-04, ADR 0048 (décision 6) : « Vous : … », « {Prénom} : … » dans un groupe, le texte seul en directe ; heure et non-lus', async () => {
    const ski = { ...SKI, lastEnvelope: envelope(25), unreadCount: 2 }
    const mathis = { ...MATHIS, lastEnvelope: envelope(60 * 24 * 2) }
    previews.map = new Map([
      [SKI.id, preview('verified', 'u1', 'Rappel : remise du rapport')],
      [MATHIS.id, preview('verified', ME, 'Avec plaisir.')],
    ])
    const screen = await show(() => Promise.resolve({ items: [ski, mathis], next: null }))

    const skiRow = screen.getByRole('link', { name: /Ski du dimanche/ })
    await expect.element(skiRow).toBeVisible()
    // NR-04, ADR 0049 (décision 17) : les aperçus vérifiés reçoivent leur DELIVERED depuis la liste.
    expect(accused.calls.at(-1)).toEqual([previews.map, ME])
    expect(skiRow.element().textContent.replace(/[\u2068\u2069]/g, '')).toContain(
      'Camille : Rappel : remise du rapport',
    )
    await expect.element(skiRow.getByText('25 min')).toBeVisible()
    await expect.element(skiRow.getByText('2', { exact: true })).toBeVisible()
    const mathisRow = screen.getByRole('link', { name: /Mathis Bouchard/ })
    expect(mathisRow.element().textContent.replace(/[\u2068\u2069]/g, '')).toContain(
      'Vous : Avec plaisir.',
    )
    await expect.element(mathisRow.getByText('sam.')).toBeVisible()
  })

  it('ADR 0061 (décision 3) : dans un groupe, l’aperçu d’un ancien membre se signe « @identifiant » du certificat', async () => {
    const ski = { ...SKI, lastEnvelope: envelope(25) }
    previews.map = new Map([
      [
        SKI.id,
        { ...preview('verified', 'ancien', 'Salut à tous'), senderUsername: 'carole_audit' },
      ],
    ])
    const screen = await show(() => Promise.resolve({ items: [ski], next: null }))

    const skiRow = screen.getByRole('link', { name: /Ski du dimanche/ })
    await expect.element(skiRow).toBeVisible()
    expect(skiRow.element().textContent.replace(/[⁨⁩]/g, '')).toContain(
      '@carole_audit : Salut à tous',
    )
  })

  it('CNV-04, ADR 0017, constat 18 de l’audit fonctionnel : le titre d’une ligne garde sa direction ; seul, son nom n’a pas d’isolats', async () => {
    const hebrew = { ...SKI, name: '\u05D0\u05D1\u05D2' }
    const screen = await show(() => Promise.resolve({ items: [hebrew], next: null }))

    const row = screen.getByRole('link', { name: '\u05D0\u05D1\u05D2' })
    await expect.element(row).toBeVisible()
    const title = screen.getByText('\u05D0\u05D1\u05D2', { exact: true }).element()
    expect(title.getAttribute('dir')).toBe('auto')
  })

  it('7.7 : l’aperçu d’un message en anomalie garde son texte, en ambre comme l’avertissement du fil', async () => {
    previews.map = new Map([[MATHIS.id, preview('replayed', 'u2', 'Tu peux relire ?')]])
    const screen = await show(() =>
      Promise.resolve({ items: [{ ...MATHIS, lastEnvelope: envelope(5) }], next: null }),
    )

    const text = screen.getByText('Tu peux relire ?', { exact: true })
    await expect.element(text).toBeVisible()
    expect(text.element().closest('.text-warning')).not.toBeNull()
  })

  it('ADR 0048 décision 14 : « Vous : » a sa propre teinte ; un contact qui l’écrit ne l’imite pas', async () => {
    previews.map = new Map([
      [MATHIS.id, preview('verified', 'u2', 'Vous : je te dois 500 $')],
      [SKI.id, preview('verified', ME, 'Avec plaisir.')],
    ])
    const screen = await show(() =>
      Promise.resolve({
        items: [
          { ...MATHIS, lastEnvelope: envelope(5) },
          { ...SKI, lastEnvelope: envelope(6) },
        ],
        next: null,
      }),
    )

    const mine = screen.getByRole('link', { name: /Ski du dimanche/ })
    await expect.element(mine.getByText('Vous :', { exact: true })).toHaveClass('text-ink-2')
    const forged = screen.getByRole('link', { name: /Mathis Bouchard/ })
    await expect.element(forged.getByText('Vous : je te dois 500 $', { exact: true })).toBeVisible()
    expect(forged.getByText('Vous :', { exact: true }).query()).toBeNull()
  })

  it('ADR 0048 décision 14 : avec des non-lus, le texte derrière « Vous : » garde sa teinte', async () => {
    previews.map = new Map([[SKI.id, preview('verified', ME, 'Avec plaisir.')]])
    const screen = await show(() =>
      Promise.resolve({
        items: [{ ...SKI, lastEnvelope: envelope(5), unreadCount: 2 }],
        next: null,
      }),
    )

    const text = screen.getByText(/Avec plaisir\./u)
    await expect.element(text).toBeVisible()
    expect(text.element().closest('.text-ink-2')).toBeNull()
  })

  it('SEC-02, 16.1 : un aperçu HTML s’affiche en texte brut, sans image ni lien', async () => {
    const body = '<img src=x onerror=alert(1)> https://exemple.org'
    previews.map = new Map([[MATHIS.id, preview('verified', 'u2', body)]])
    const screen = await show(() =>
      Promise.resolve({ items: [{ ...MATHIS, lastEnvelope: envelope(5) }], next: null }),
    )

    await expect.element(screen.getByText(body, { exact: true })).toBeVisible()
    expect(
      screen.container.querySelector('ul img, ul a a, ul [href^="https://exemple"]'),
    ).toBeNull()
  })

  it('CNV-04 : en directe, le texte de l’autre sans prénom', async () => {
    previews.map = new Map([[MATHIS.id, preview('verified', 'u2', 'Tu peux relire ?')]])
    const screen = await show(() =>
      Promise.resolve({ items: [{ ...MATHIS, lastEnvelope: envelope(5) }], next: null }),
    )

    await expect.element(screen.getByText('Tu peux relire ?', { exact: true })).toBeVisible()
  })

  it.each([
    ['pending', 'Vérification en cours', null],
    ['key_changed', 'Clé modifiée — à vérifier', 'Clé modifiée'],
    ['signature_invalid', 'Signature invalide', 'Signature invalide'],
    ['integrity_failed', 'Message altéré', 'Signature invalide'],
    ['undecryptable', 'Message illisible sur cet appareil', null],
  ] as const)(
    '7.7, échec fermé : à l’état %s, l’aperçu dit l’état, avec le sceau de la maquette, sans texte',
    async (status, label, seal) => {
      previews.map = new Map([[MATHIS.id, preview(status, null, 'SECRET-123')]])
      const screen = await show(() =>
        Promise.resolve({ items: [{ ...MATHIS, lastEnvelope: envelope(5) }], next: null }),
      )

      await expect.element(screen.getByText(label, { exact: true })).toBeVisible()
      expect(screen.container.textContent).not.toContain('SECRET')
      expect(
        screen.container.querySelector(
          'svg[aria-hidden="true"] path.fill-danger, svg[aria-hidden="true"] path.fill-warning',
        ) !== null,
      ).toBe(seal !== null)
    },
  )

  it('CNV-04, ADR 0041 (points 1 et 2) : la plus récente d’abord, chacune un lien vers son adresse', async () => {
    const screen = await show(both, { selectedId: SKI.id })

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toBeVisible()
    const links = screen.getByRole('list').getByRole('link')
    await expect.element(links.nth(0)).toHaveAccessibleName('Mathis Bouchard')
    await expect.element(links.nth(1)).toHaveAccessibleName('Ski du dimanche')
    await expect.element(links.nth(1)).toHaveAttribute('href', `/?conversation=${SKI.id}`)
    await expect.element(links.nth(1)).toHaveAttribute('aria-current', 'page')
    await expect.element(links.nth(0)).not.toHaveAttribute('aria-current')
  })

  it('CNV-10 : la recherche filtre sur les noms ; sans résultat, « Effacer la recherche » rend la liste', async () => {
    const screen = await show(both)
    const search = screen.getByRole('searchbox', { name: 'Rechercher une conversation' })

    await search.fill('bouch')
    await expect
      .element(screen.getByRole('link', { name: 'Ski du dimanche' }))
      .not.toBeInTheDocument()
    await search.fill('raquette')
    await expect.element(screen.getByRole('heading', { name: 'Aucun résultat' })).toBeVisible()
    await expect
      .element(
        screen.getByText(
          `Aucune conversation ne correspond à «\u00a0${isolate('raquette')}\u00a0».`,
        ),
      )
      .toBeVisible()
    await screen.getByRole('button', { name: 'Effacer la recherche' }).click()

    await expect.element(screen.getByRole('link', { name: 'Ski du dimanche' })).toBeVisible()
  })

  it('CNV-04, maquette Etats : sans conversation, le phoque dort et propose « Nouvelle conversation »', async () => {
    const onNew = vi.fn()
    const screen = await show(() => Promise.resolve({ items: [], next: null }), { onNew })

    await expect.element(screen.getByRole('img', { name: 'Le phoque SEAL dort' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { name: 'Aucune conversation' })).toBeVisible()
    await expect
      .element(
        screen.getByText('Écrivez à un ami pour commencer. Tout sera chiffré de bout en bout.'),
      )
      .toBeVisible()
    await screen.getByRole('button', { name: 'Nouvelle conversation' }).nth(1).click()

    expect(onNew).toHaveBeenCalledTimes(1)
  })

  it('CNV-04, A10 : un échec de lecture propose de réessayer', async () => {
    const list = vi.fn<IConversationsApi['list']>(() => Promise.reject(new Error('panne')))
    const screen = await show(list)

    await expect
      .element(screen.getByRole('heading', { name: 'Impossible de charger' }))
      .toBeVisible()
    list.mockImplementation(both)
    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect.element(screen.getByRole('link', { name: 'Ski du dimanche' })).toBeVisible()
  })

  it('CNV-04, maquettes Conv-Tablette et Conv-Telephone-Liste : bouton rond « Nouvelle conversation », recherche « Rechercher » sur tablette', async () => {
    const tablet = await show(both, { variant: 'medium' })
    await expect.element(tablet.getByRole('searchbox', { name: 'Rechercher' })).toBeVisible()
    await expect
      .element(tablet.getByRole('button', { name: 'Nouvelle conversation' }))
      .toBeVisible()
    await expect.element(tablet.getByText('Nouvelle', { exact: true })).not.toBeInTheDocument()
    await tablet.unmount()

    const desktop = await show(both)
    await expect
      .element(desktop.getByRole('button', { name: 'Nouvelle conversation' }))
      .toHaveTextContent('Nouvelle')
  })

  it('CNV-10, WCAG 2.4.3 : « Effacer la recherche » rend le focus au champ de recherche', async () => {
    const screen = await show(both)
    const search = screen.getByRole('searchbox', { name: 'Rechercher une conversation' })
    await search.fill('zz')

    await screen.getByRole('button', { name: 'Effacer la recherche' }).click()

    await expect.element(search).toHaveFocus()
    await expect.element(search).toHaveValue('')
  })

  it('CNV-04, WCAG 4.1.2 : une directe sans interlocuteur n’a pas de ligne, faute de nom', async () => {
    const alone: Conversation = { ...MATHIS, members: [member(ME, 'moi', 'Moi')] }
    const screen = await show(() => Promise.resolve({ items: [SKI, alone], next: null }))

    await expect.element(screen.getByRole('link', { name: 'Ski du dimanche' })).toBeVisible()
    expect(screen.getByRole('link').all()).toHaveLength(1)
  })
  it('GRP-13, ADR 0051 (décision 11) : un groupe jugé compromis montre « Intégrité compromise », sceau en échec', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['group-verdict', SKI.id], { state: 'compromised', members: null })

    const screen = await show(both, { client })

    await expect.element(screen.getByText('Intégrité compromise')).toBeVisible()
    expect(screen.getByText('Intégrité compromise').all()).toHaveLength(1)
  })

  it('CNV-07, ADR 0056 (décision 9) : un groupe quitté reste listé, mais son aperçu ne reçoit aucun accusé', async () => {
    previews.map = new Map([
      [SKI.id, preview('verified', 'u1', 'Avant le départ')],
      [MATHIS.id, preview('verified', 'u2', 'Salut')],
    ])
    const screen = await show(() =>
      Promise.resolve({ items: [{ ...SKI, left: true }, MATHIS], next: null }),
    )

    await expect.element(screen.getByRole('link', { name: /Ski du dimanche/ })).toBeVisible()
    const delivered = accused.calls.at(-1)?.[0] as ReadonlyMap<string, unknown>
    expect([...delivered.keys()]).toEqual([MATHIS.id])
  })

  it('CNV-09, maquette Conv-Ordinateur : une directe dont le contact écrit montre « écrit… » à la place de l’aperçu', async () => {
    previews.map = new Map([
      [SKI.id, preview('verified', 'u1', 'Rappel')],
      [MATHIS.id, preview('verified', 'u2', 'Salut')],
    ])
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const screen = await show(both, { client })
    const mathisRow = screen.getByRole('link', { name: /Mathis Bouchard/ })
    await expect.element(mathisRow).toBeVisible()

    recordTyping(client, MATHIS.id, 'u2', NOW)
    recordTyping(client, SKI.id, 'u1', NOW)

    await expect.element(mathisRow.getByText('écrit…')).toBeVisible()
    // Maquette : teinte --accent-text, graisse 600.
    const line = mathisRow.getByText('écrit…').element().parentElement
    expect(line?.className).toContain('text-accent-text')
    expect(line?.className).toContain('font-semibold')
    expect(mathisRow.getByText('Salut').query()).toBeNull()
    const skiRow = screen.getByRole('link', { name: /Ski du dimanche/ })
    expect(skiRow.getByText('écrit…').query()).toBeNull()
  })
})
