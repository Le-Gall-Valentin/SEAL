import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import {
  type Friend,
  FriendsApiProvider,
  type IFriendsApi,
  type ReceivedRequest,
  type SentRequest,
} from '@/entities/friend'
import { AnswerFriendRequestApiProvider } from '@/features/answer-friend-request'
import { BlocksApiProvider } from '@/features/block-user'
import { RemoveFriendApiProvider } from '@/features/remove-friend'
import { SendFriendRequestApiProvider } from '@/features/send-friend-request'
import { type OpenedDirect, StartDirectApiProvider } from '@/features/start-direct-conversation'
import { ApiError, isolate, NetworkError } from '@/shared/lib'
import { FriendsPage } from './FriendsPage'

const id = (n: number) => `0192f7a1-0000-7000-8000-${String(n).padStart(12, '0')}`
const friend = (n: number, displayName: string, username: string): Friend => ({
  userId: id(n),
  username,
  displayName,
  friendsSince: new Date(0),
  lastInteractionAt: null,
  interactionCount30d: 0,
})
const FRIENDS = [
  friend(1, 'Thomas Lavoie', 'thomas.lavoie'),
  friend(2, 'Inès Côté', 'ines.cote'),
  friend(3, 'Camille Tremblay', 'camille.tremblay'),
]
const RECEIVED: ReceivedRequest[] = [
  {
    id: id(11),
    userId: id(21),
    username: 'sarah.belanger',
    displayName: 'Sarah Bélanger',
    createdAt: new Date(),
  },
  {
    id: id(12),
    userId: id(22),
    username: 'jade.morin',
    displayName: 'Jade Morin',
    createdAt: new Date(),
  },
]
const SENT: SentRequest[] = [
  { id: id(13), userId: id(23), username: 'antoine.roy', createdAt: new Date() },
]

const never = () => Promise.reject(new Error('non attendu'))

/** Règles de style d'une feuille, y compris celles des couches (@layer). */
function cssRulesOf(sheet: CSSStyleSheet | CSSGroupingRule): CSSStyleRule[] {
  return Array.from(sheet.cssRules).flatMap((rule) =>
    rule instanceof CSSStyleRule ? [rule] : rule instanceof CSSGroupingRule ? cssRulesOf(rule) : [],
  )
}

interface Fakes {
  readonly friends?: IFriendsApi['friends']
  readonly received?: readonly ReceivedRequest[]
  readonly receivedApi?: IFriendsApi['receivedRequests']
  readonly sentApi?: IFriendsApi['sentRequests']
  readonly send?: (username: string) => Promise<SentRequest>
  readonly accept?: (requestId: string) => Promise<void>
  readonly unfriend?: (userId: string) => Promise<void>
  readonly block?: (userId: string) => Promise<void>
  readonly openDirect?: (userId: string) => Promise<OpenedDirect>
  readonly client?: QueryClient
}

/** Écran d'arrivée : montre la conversation de l'adresse (ADR 0041, point 1). */
function OpenedConversation() {
  const [params] = useSearchParams()
  return <p>{`conversation ${params.get('conversation') ?? ''}`}</p>
}

async function renderAt(entry: string, width: number, height: number, fakes: Fakes = {}) {
  await page.viewport(width, height)
  const router = createMemoryRouter(
    [
      // ADR 0062 (décision 2) : le cadre à hauteur d'écran de la coque.
      {
        path: '/amis',
        element: (
          <div data-testid="cadre" className="flex h-dvh flex-col overflow-hidden">
            <FriendsPage />
          </div>
        ),
      },
      { path: '/', element: <OpenedConversation /> },
    ],
    { initialEntries: [entry] },
  )
  const client = fakes.client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const friendsApi: IFriendsApi = {
    friends: fakes.friends ?? (() => Promise.resolve({ items: FRIENDS, next: null })),
    receivedRequests:
      fakes.receivedApi ??
      (() => Promise.resolve({ items: fakes.received ?? RECEIVED, next: null })),
    sentRequests: fakes.sentApi ?? (() => Promise.resolve({ items: SENT, next: null })),
  }
  const accept = vi.fn(fakes.accept ?? (() => Promise.resolve()))
  const screen = await render(
    <QueryClientProvider client={client}>
      <FriendsApiProvider api={friendsApi}>
        <SendFriendRequestApiProvider api={{ send: fakes.send ?? never }}>
          <AnswerFriendRequestApiProvider api={{ accept, decline: never, revoke: never }}>
            <RemoveFriendApiProvider api={{ unfriend: fakes.unfriend ?? never }}>
              <StartDirectApiProvider api={{ openDirect: fakes.openDirect ?? never }}>
                <BlocksApiProvider
                  api={{
                    block: fakes.block ?? never,
                    unblock: never,
                    blocked: () => Promise.resolve([]),
                  }}
                >
                  <RouterProvider router={router} />
                </BlocksApiProvider>
              </StartDirectApiProvider>
            </RemoveFriendApiProvider>
          </AnswerFriendRequestApiProvider>
        </SendFriendRequestApiProvider>
      </FriendsApiProvider>
    </QueryClientProvider>,
  )
  return { screen, accept, client }
}

describe('pages/friends : écran Amis (Amis-Ordinateur, Amis-Tablette, Amis-Telephone, ADR 0038)', () => {
  afterEach(async () => {
    await page.viewport(1280, 800)
  })

  it('FRD-10, ADR 0062 (décision 2), Amis-Ordinateur : une longue liste défile dans sa zone, le cadre garde la hauteur de l’écran', async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      friend(100 + index, `Ami Numéro ${String(index)}`, `ami.${String(index)}`),
    )
    const { screen } = await renderAt('/amis', 1440, 700, {
      friends: () => Promise.resolve({ items: many, next: null }),
    })
    await expect.element(screen.getByText('Ami Numéro 29')).toBeInTheDocument()

    const frame = screen.getByTestId('cadre').element()
    expect(frame.getBoundingClientRect().height).toBe(700)
    const zone = frame.firstElementChild
    expect(zone === null ? undefined : getComputedStyle(zone).overflowY).toBe('auto')
    expect(zone !== null && zone.scrollHeight > zone.clientHeight).toBe(true)
  })

  it('FRD-10, Amis-Ordinateur : titre, onglets, amis triés par nom, compteur, aside « Ajouter un ami »', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    await expect.element(screen.getByRole('heading', { level: 1, name: 'Amis' })).toBeVisible()
    const tabs = screen.getByRole('navigation', { name: 'Sections' })
    await expect
      .element(tabs.getByRole('link', { name: /^Amis/ }))
      .toHaveAttribute('aria-current', 'page')
    await expect
      .element(tabs.getByRole('link', { name: 'Invitations 2 invitations en attente' }))
      .toBeVisible()
    // WAI-ARIA 1.2 : aria-label est interdit sur un span générique ; le nombre se dit en texte masqué.
    expect(tabs.element().querySelector('span[aria-label]')).toBeNull()
    await expect.element(screen.getByText('3 amis')).toBeVisible()
    const names = screen
      .getByRole('listitem')
      .elements()
      .map((item) => item.querySelector('span.truncate.font-semibold')?.textContent)
    expect(names).toEqual(['Camille Tremblay', 'Inès Côté', 'Thomas Lavoie'])
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ajouter un ami' }))
      .toBeVisible()
    await expect.element(screen.getByLabelText('Identifiant')).toBeVisible()
    // CNV-01, ADR 0038 (point 3) : « Envoyer un message » arrive avec les conversations (ADR 0041).
    await expect
      .element(screen.getByRole('button', { name: `Envoyer un message — ${isolate('Inès Côté')}` }))
      .toBeVisible()
  })

  it('CNV-01, FRD-11, ADR 0038 (point 3) : le menu offre « Envoyer un message », « Retirer des amis », qui demande confirmation, puis « Bloquer » (FRD-12)', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    const more = screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' })
    await more.click()

    const menu = screen.getByRole('menu', { name: 'Actions — Inès Côté' })
    await expect.element(menu).toBeVisible()
    expect(
      menu
        .getByRole('menuitem')
        .elements()
        .map((item) => item.textContent),
    ).toEqual(['Envoyer un message', 'Retirer des amis', 'Bloquer'])
    await expect.element(menu.getByRole('menuitem', { name: 'Envoyer un message' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    await expect.element(menu.getByRole('menuitem', { name: 'Retirer des amis' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect.element(more).toHaveFocus()
    expect(screen.getByRole('menu').elements()).toHaveLength(0)

    await more.click()
    await screen.getByRole('menuitem', { name: 'Retirer des amis' }).click()
    await expect
      .element(
        screen.getByRole('alertdialog', { name: `Retirer ${isolate('Inès Côté')} de vos amis ?` }),
      )
      .toBeVisible()
  })

  it('FRD-10, ADR 0038 (point 6) : la recherche filtre sans diacritiques ; sans résultat, « Effacer la recherche »', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    // ADR 0038 (point 9) : pas de croix native de Chromium dans le champ, absente de la maquette.
    // Chromium ne calcule pas le style de ce pseudo-élément : on vérifie la règle chargée par la page.
    const rules = Array.from(document.styleSheets).flatMap((sheet) => cssRulesOf(sheet))
    expect(
      rules.some(
        (rule) =>
          rule.selectorText.includes('::-webkit-search-cancel-button') &&
          rule.style.getPropertyValue('appearance') === 'none',
      ),
    ).toBe(true)
    await screen.getByRole('searchbox', { name: 'Rechercher un ami' }).fill('ines')
    await expect.poll(() => screen.getByRole('listitem').elements().length).toBe(1)
    await screen.getByRole('searchbox', { name: 'Rechercher un ami' }).fill('zzz')
    await expect.element(screen.getByText('Aucun ami ne correspond à « zzz ».')).toBeVisible()
    // ADR 0038 (point 9) : la carte « Conversations · recherche » d'Etats.
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Aucun résultat' }))
      .toBeVisible()
    await expect.element(screen.getByRole('img', { name: 'Le phoque SEAL cherche' })).toBeVisible()
    await screen.getByRole('button', { name: 'Effacer la recherche' }).click()
    await expect.poll(() => screen.getByRole('listitem').elements().length).toBe(3)
  })

  it('FRD-01, Amis-Tablette : onglet Invitations, reçues puis envoyées ; ajout par le bouton et la feuille', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180)

    await expect
      .element(screen.getByRole('link', { name: /^Invitations/ }))
      .toHaveAttribute('aria-current', 'page')
    await expect.element(screen.getByRole('region', { name: /Reçues/ })).toBeVisible()
    await expect.element(screen.getByText('Sarah Bélanger')).toBeVisible()
    await expect.element(screen.getByRole('region', { name: 'Envoyées' })).toBeVisible()
    await expect.element(screen.getByText('@antoine.roy')).toBeVisible()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Ajouter un ami' }).elements(),
    ).toHaveLength(0)

    await screen.getByRole('button', { name: 'Ajouter un ami' }).click()
    await expect.element(screen.getByRole('dialog', { name: 'Ajouter un ami' })).toBeVisible()
    await screen.getByRole('button', { name: 'Fermer' }).click()
    expect(screen.getByRole('dialog').elements()).toHaveLength(0)
  })

  it('FRD-10, ADR 0038 (point 9), Etats « Amis · compte neuf » : mesures de la carte', async () => {
    const { screen } = await renderAt('/amis', 1440, 900, {
      friends: () => Promise.resolve({ items: [], next: null }),
    })
    const title = screen.getByRole('heading', { name: 'Pas encore d’amis' })
    await expect.element(title).toBeVisible()

    const card = title.element().parentElement
    const text = title.element().nextElementSibling
    const button = text?.nextElementSibling
    expect(card && getComputedStyle(card).padding).toBe('22px 22px 24px')
    expect(getComputedStyle(title.element()).marginTop).toBe('12px')
    expect(getComputedStyle(title.element()).letterSpacing).toBe('-0.18px')
    expect(text && getComputedStyle(text).marginTop).toBe('6px')
    expect(text && getComputedStyle(text).maxWidth).toBe('260px')
    expect(button && getComputedStyle(button).marginTop).toBe('16px')
    expect(button && getComputedStyle(button).paddingLeft).toBe('12px')
  })

  it('FRD-01, ADR 0038 (point 9), Amis-Tablette : 10 px entre le titre d’une section d’invitations et sa liste', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180)

    const title = screen.getByRole('heading', { level: 2, name: /Reçues/ })
    await expect.element(title).toBeVisible()

    expect(getComputedStyle(title.element()).marginBottom).toBe('10px')
  })

  it('FRD-01, ADR 0038 (point 2) : invitations vides annoncées', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180, { received: [] })

    await expect.element(screen.getByText('Aucune invitation reçue.')).toBeVisible()
  })

  it('FRD-01, ADR 0038 (point 8) : « Accepter l’invitation » du formulaire accepte l’invitation du 409', async () => {
    const { screen, accept } = await renderAt('/amis', 1440, 900, {
      send: () =>
        Promise.reject(new ApiError(409, 'INCOMING_REQUEST_EXISTS', { requestId: id(11) })),
    })

    await screen.getByLabelText('Identifiant').fill('sarah.belanger')
    await screen.getByRole('button', { name: 'Envoyer l’invitation' }).click()
    await screen.getByRole('button', { name: 'Accepter l’invitation' }).click()

    await expect.poll(() => accept.mock.calls).toEqual([[id(11)]])
  })

  describe('FRD-01 : acceptation depuis le formulaire', () => {
    const incoming = () =>
      Promise.reject(new ApiError(409, 'INCOMING_REQUEST_EXISTS', { requestId: id(11) }))

    async function sendAndAccept(screen: Awaited<ReturnType<typeof renderAt>>['screen']) {
      await screen.getByLabelText('Identifiant').fill('sarah.belanger')
      await screen.getByRole('button', { name: 'Envoyer l’invitation' }).click()
      await screen.getByRole('button', { name: 'Accepter l’invitation' }).click()
    }

    async function announcedOnce(
      screen: Awaited<ReturnType<typeof renderAt>>['screen'],
      text: string,
    ) {
      await expect.poll(() => screen.getByText(text).elements().length).toBeGreaterThan(0)
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(screen.getByText(text).elements()).toHaveLength(1)
    }

    it('FRD-01, ADR 0038 (point 9) : acceptée, le champ se vide', async () => {
      const { screen } = await renderAt('/amis', 1440, 900, { send: incoming })

      await sendAndAccept(screen)

      await expect.element(screen.getByLabelText('Identifiant')).toHaveValue('')
    })

    it('FRD-01, ADR 0038 (point 9) : une invitation close entre-temps n’est annoncée qu’une fois', async () => {
      const { screen } = await renderAt('/amis', 1440, 900, {
        send: incoming,
        accept: () => Promise.reject(new ApiError(404, 'NOT_FOUND')),
      })

      await sendAndAccept(screen)

      await announcedOnce(screen, 'Cette invitation n’existe plus.')
    })

    it('FRD-01, ADR 0038 (point 9) : un échec réseau s’annonce une fois et garde « Accepter l’invitation »', async () => {
      const { screen } = await renderAt('/amis', 1440, 900, {
        send: incoming,
        accept: () => Promise.reject(new NetworkError()),
      })

      await sendAndAccept(screen)

      await announcedOnce(screen, 'Connexion impossible. Vérifiez votre réseau puis réessayez.')
      await expect
        .element(screen.getByRole('button', { name: 'Accepter l’invitation' }))
        .toBeEnabled()
    })

    it('FRD-01, ADR 0038 (point 9) : pendant la réponse d’une ligne, « Accepter l’invitation » est inactif', async () => {
      const { screen } = await renderAt('/amis?onglet=invitations', 1440, 900, {
        send: incoming,
        accept: () => new Promise<void>(() => undefined),
      })
      await screen.getByLabelText('Identifiant').fill('sarah.belanger')
      await screen.getByRole('button', { name: 'Envoyer l’invitation' }).click()

      await screen.getByRole('button', { name: 'Accepter — Sarah Bélanger' }).click()

      await expect
        .element(screen.getByRole('button', { name: 'Accepter l’invitation' }))
        .toBeDisabled()
    })
  })

  it('FRD-01, Etats, Amis-Telephone : compte neuf, « Pas encore d’amis » et sa feuille ; aucun défilement horizontal', async () => {
    const { screen } = await renderAt('/amis', 390, 844, {
      friends: () => Promise.resolve({ items: [], next: null }),
    })

    await expect.element(screen.getByRole('heading', { name: 'Pas encore d’amis' })).toBeVisible()
    await screen.getByRole('button', { name: 'Ajouter un ami' }).last().click()
    await expect.element(screen.getByRole('dialog', { name: 'Ajouter un ami' })).toBeVisible()
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390)
  })

  it('FRD-01 : pendant une réponse, les boutons des autres invitations sont désactivés', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180, {
      accept: () => new Promise<void>(() => undefined),
    })

    await screen.getByRole('button', { name: 'Accepter — Sarah Bélanger' }).click()

    await expect
      .element(screen.getByRole('button', { name: 'Accepter — Jade Morin' }))
      .toBeDisabled()
  })

  it('FRD-11, WCAG 2.4.3 : la confirmation fermée par Échap rend le focus au bouton « Plus d’actions »', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    const more = screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' })
    await more.click()
    // « Envoyer un message » vient d'abord (Amis-Ordinateur) : la flèche mène à « Retirer des amis ».
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await expect.element(screen.getByRole('alertdialog')).toBeVisible()
    await userEvent.keyboard('{Escape}')

    await expect.element(more).toHaveFocus()
  })

  it('FRD-11, WCAG 2.4.3 : après un retrait réussi, le focus passe au titre « Amis »', async () => {
    let removed = false
    const { screen } = await renderAt('/amis', 1440, 900, {
      friends: () =>
        Promise.resolve({
          items: removed ? FRIENDS.filter((f) => f.displayName !== 'Inès Côté') : FRIENDS,
          next: null,
        }),
      unfriend: () => {
        removed = true
        return Promise.resolve()
      },
    })

    await screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' }).click()
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await screen.getByRole('button', { name: 'Retirer', exact: true }).click()

    await expect.element(screen.getByRole('heading', { level: 1, name: 'Amis' })).toHaveFocus()
  })

  it('FRD-12, Amis-Ordinateur : « Bloquer », dernier du menu et en --danger, ouvre « Bloquer @ines.cote ? »', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    await screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' }).click()
    const items = screen
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent)
    expect(items).toEqual(['Envoyer un message', 'Retirer des amis', 'Bloquer'])
    const block = screen.getByRole('menuitem', { name: 'Bloquer' })
    await expect.element(block).toHaveClass('text-danger')
    await userEvent.keyboard('{End}{Enter}')

    await expect
      .element(screen.getByRole('alertdialog', { name: `Bloquer @${isolate('ines.cote')} ?` }))
      .toBeVisible()
  })

  it('FRD-12, WCAG 2.4.3 : le blocage confirmé retire l’ami de la liste ; le focus passe au titre « Amis »', async () => {
    let blocked = false
    const block = vi.fn(() => {
      blocked = true
      return Promise.resolve()
    })
    const { screen } = await renderAt('/amis', 1440, 900, {
      friends: () =>
        Promise.resolve({
          items: blocked ? FRIENDS.filter((f) => f.displayName !== 'Inès Côté') : FRIENDS,
          next: null,
        }),
      block,
    })

    await screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' }).click()
    await screen.getByRole('menuitem', { name: 'Bloquer' }).click()
    await screen.getByRole('button', { name: 'Bloquer', exact: true }).click()

    await expect.element(screen.getByRole('heading', { level: 1, name: 'Amis' })).toHaveFocus()
    expect(screen.getByText('Inès Côté').elements()).toHaveLength(0)
    expect(block).toHaveBeenCalledExactlyOnceWith(FRIENDS[1]?.userId)
  })

  it('FRD-12, ADR 0056 (décision 12) : « Bloquer » sur une invitation reçue confirme, bloque l’émetteur et retire l’invitation', async () => {
    let blocked = false
    const block = vi.fn(() => {
      blocked = true
      return Promise.resolve()
    })
    const { screen } = await renderAt('/amis?onglet=invitations', 390, 844, {
      receivedApi: () =>
        Promise.resolve({ items: blocked ? RECEIVED.slice(1) : RECEIVED, next: null }),
      block,
    })

    await screen.getByRole('button', { name: 'Bloquer — Sarah Bélanger' }).click()
    await expect
      .element(screen.getByRole('alertdialog', { name: `Bloquer @${isolate('sarah.belanger')} ?` }))
      .toBeVisible()
    await screen.getByRole('button', { name: 'Bloquer', exact: true }).click()

    await expect.element(screen.getByRole('heading', { level: 1, name: 'Amis' })).toHaveFocus()
    expect(screen.getByText('Sarah Bélanger').elements()).toHaveLength(0)
    expect(block).toHaveBeenCalledExactlyOnceWith(RECEIVED[0]?.userId)
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390)
  })

  it('FRD-11, Amis-Ordinateur : un séparateur précède « Retirer des amis »', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    await screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' }).click()

    const menu = screen.getByRole('menu').element()
    const children = Array.from(menu.children).map((child) =>
      child.getAttribute('role') === 'separator' ? '—' : child.textContent,
    )
    expect(children).toEqual(['Envoyer un message', '—', 'Retirer des amis', 'Bloquer'])
  })

  it('FRD-11, WCAG 2.1.1 : le focus sur le menu lui-même, Flèche haut va à la dernière entrée, Flèche bas à la première', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)
    await screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' }).click()
    const menu = screen.getByRole('menu')

    menu.element().focus()
    await userEvent.keyboard('{ArrowUp}')
    await expect.element(screen.getByRole('menuitem', { name: 'Bloquer' })).toHaveFocus()

    menu.element().focus()
    await userEvent.keyboard('{ArrowDown}')
    await expect.element(screen.getByRole('menuitem', { name: 'Envoyer un message' })).toHaveFocus()
  })

  it('FRD-11, WCAG 2.1.1 : le menu d’un ami se ferme au clic hors de lui et à Tab', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)
    const more = screen.getByRole('button', { name: 'Plus d’actions — Inès Côté' })
    const item = screen.getByRole('menuitem', { name: 'Envoyer un message' })

    await more.click()
    await expect.element(item).toBeVisible()
    await screen.getByRole('heading', { level: 1, name: 'Amis' }).click()
    await expect.poll(() => item.elements().length).toBe(0)

    await more.click()
    await expect.element(item).toHaveFocus()
    await userEvent.keyboard('{Tab}')
    await expect.poll(() => item.elements().length).toBe(0)
  })

  it('FRD-01, A10 : onglet Invitations, une liste en échec donne l’état d’erreur ; « Réessayer » relit les deux listes', async () => {
    let receivedCalls = 0
    let sentCalls = 0
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180, {
      receivedApi: () => {
        receivedCalls += 1
        return receivedCalls === 1
          ? Promise.reject(new NetworkError())
          : Promise.resolve({ items: RECEIVED, next: null })
      },
      sentApi: () => {
        sentCalls += 1
        return Promise.resolve({ items: SENT, next: null })
      },
    })

    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect.element(screen.getByText('Sarah Bélanger')).toBeVisible()
    expect(receivedCalls).toBe(2)
    expect(sentCalls).toBe(2)
  })

  it('FRD-01, ADR 0038 (point 4) : dès 1024 px, l’aside « Ajouter un ami » est aussi sur l’onglet Invitations', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 1440, 900)

    await expect
      .element(screen.getByRole('complementary', { name: 'Ajouter un ami' }))
      .toBeVisible()
  })

  it('FRD-01, ADR 0038 (point 4) : sur tablette, la feuille a la largeur du contenu et reste ouverte après un envoi', async () => {
    const { screen } = await renderAt('/amis', 820, 1180, {
      send: () =>
        Promise.resolve({ id: id(14), userId: id(24), username: 'noa.g', createdAt: new Date() }),
    })

    await screen.getByRole('button', { name: 'Ajouter un ami' }).first().click()
    const sheet = screen.getByRole('dialog', { name: 'Ajouter un ami' })
    await expect.element(sheet).toBeVisible()
    expect(sheet.element().getBoundingClientRect().width).toBe(
      document.querySelector('main')?.getBoundingClientRect().width,
    )
    await sheet.getByLabelText('Identifiant').fill('noa.g')
    await sheet.getByRole('button', { name: 'Envoyer l’invitation' }).click()

    await expect
      .poll(() => sheet.element().querySelector('[role="status"]')?.textContent)
      .toContain('Invitation envoyée à @noa.g.')
    await expect.element(sheet).toBeVisible()
  })

  it('FRD-01, ADR 0038 (point 2) : « Aucune invitation envoyée. » et « 1 invitation en attente »', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180, {
      received: RECEIVED.slice(0, 1),
      sentApi: () => Promise.resolve({ items: [], next: null }),
    })

    await expect.element(screen.getByText('Aucune invitation envoyée.')).toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Invitations 1 invitation en attente' }))
      .toBeVisible()
  })

  it('FRD-10, ADR 0038 (point 2) : « 1 ami » et la pastille du nombre d’amis', async () => {
    const { screen } = await renderAt('/amis', 1440, 900, {
      friends: () => Promise.resolve({ items: FRIENDS.slice(0, 1), next: null }),
    })

    await expect.element(screen.getByText('1 ami', { exact: true })).toBeVisible()
    await expect.element(screen.getByRole('link', { name: 'Amis 1' })).toBeVisible()
  })

  it('FRD-01, ADR 0038 (point 4) : sur ordinateur, « Ajouter un ami » de l’état vide donne le focus au champ', async () => {
    const { screen } = await renderAt('/amis', 1440, 900, {
      friends: () => Promise.resolve({ items: [], next: null }),
    })

    await screen.getByRole('button', { name: 'Ajouter un ami' }).click()

    await expect.element(screen.getByLabelText('Identifiant')).toHaveFocus()
  })

  it('FRD-01, ADR 0038 (point 9) : sous 1024 px, une invitation acceptée depuis la feuille la ferme', async () => {
    const { screen } = await renderAt('/amis', 820, 1180, {
      send: () =>
        Promise.reject(new ApiError(409, 'INCOMING_REQUEST_EXISTS', { requestId: id(11) })),
    })
    await screen.getByRole('button', { name: 'Ajouter un ami' }).first().click()
    const sheet = screen.getByRole('dialog', { name: 'Ajouter un ami' })
    await sheet.getByLabelText('Identifiant').fill('sarah.belanger')
    await sheet.getByRole('button', { name: 'Envoyer l’invitation' }).click()

    await sheet.getByRole('button', { name: 'Accepter l’invitation' }).click()

    await expect.poll(() => screen.getByRole('dialog').elements().length).toBe(0)
  })

  it('FRD-01, ADR 0038 (point 2) : une invitation close ailleurs, acceptée d’une ligne, s’annonce en haut de la page', async () => {
    const { screen } = await renderAt('/amis?onglet=invitations', 820, 1180, {
      accept: () => Promise.reject(new ApiError(404, 'NOT_FOUND')),
    })

    await screen.getByRole('button', { name: 'Accepter — Sarah Bélanger' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Cette invitation n’existe plus.')
  })

  it('FRD-10, A10 : une relecture en échec garde la liste déjà chargée', async () => {
    let calls = 0
    const { screen, client } = await renderAt('/amis', 1440, 900, {
      friends: () => {
        calls++
        return calls === 1
          ? Promise.resolve({ items: FRIENDS, next: null })
          : Promise.reject(new ApiError(503, 'INTERNAL_ERROR'))
      },
    })
    await expect.element(screen.getByText('Inès Côté')).toBeVisible()

    await client.refetchQueries({ queryKey: ['friends', 'list'] })
    await expect.poll(() => client.getQueryState(['friends', 'list'])?.status).toBe('error')
    // Laisse React rendre l'état d'erreur avant de vérifier qu'il n'a pas effacé la liste.
    await new Promise((resolve) => setTimeout(resolve, 100))

    await expect.element(screen.getByText('Inès Côté')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Réessayer' }).elements()).toHaveLength(0)
  })

  it('SEC-01, ADR 0024 : recherche bornée à 64 caractères, sans défilement horizontal à 390 px', async () => {
    const { screen } = await renderAt('/amis', 390, 844)

    const search = screen.getByRole('searchbox', { name: 'Rechercher un ami' })
    await search.fill('x'.repeat(80))

    expect((search.element() as HTMLInputElement).value).toHaveLength(64)
    await expect.element(screen.getByRole('button', { name: 'Effacer la recherche' })).toBeVisible()
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390)
  })

  it('FRD-01, ADR 0038 (point 4) : la feuille s’ouvre le focus dans le champ Identifiant', async () => {
    const { screen } = await renderAt('/amis', 820, 1180)

    await screen.getByRole('button', { name: 'Ajouter un ami' }).click()

    await expect.element(screen.getByLabelText('Identifiant')).toHaveFocus()
  })

  it('FRD-10, A10, Etats : un échec de lecture propose « Réessayer »', async () => {
    const { screen } = await renderAt('/amis', 1440, 900, {
      friends: () => Promise.reject(new ApiError(500, 'INTERNAL_ERROR')),
    })

    await expect.element(screen.getByRole('button', { name: 'Réessayer' })).toBeVisible()
  })

  it('CNV-01, ADR 0041 (point 1) : « Envoyer un message » ouvre la directe, trouvée ou créée', async () => {
    const openDirect = vi.fn(() =>
      Promise.resolve({
        created: false,
        conversation: {
          id: 'd-1',
          type: 'DIRECT' as const,
          name: null,
          members: [],
          createdAt: new Date(0),
          lastServerSeq: 0,
          lastSenderSeq: null,
          memberships: [],
          lastEnvelope: null,
          unreadCount: 0,
          left: false,
        },
      }),
    )
    const { screen } = await renderAt('/amis', 1440, 900, { openDirect })

    await screen
      .getByRole('button', { name: `Envoyer un message — ${isolate('Inès Côté')}` })
      .click()

    await expect.element(screen.getByText('conversation d-1')).toBeVisible()
    expect(openDirect).toHaveBeenCalledWith(
      FRIENDS.find((f) => f.displayName === 'Inès Côté')?.userId,
    )
  })

  it('FRD-21, ADR 0041 (point 4) : un ami retiré entre-temps, le refus s’annonce', async () => {
    const { screen } = await renderAt('/amis', 1440, 900, {
      openDirect: () => Promise.reject(new ApiError(403, 'NOT_FRIENDS')),
    })

    await screen
      .getByRole('button', { name: `Envoyer un message — ${isolate('Inès Côté')}` })
      .click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'Vous ne pouvez ajouter que vos amis. Leur liste vient d’être mise à jour.',
      )
  })

  it('CNV-01 : pendant l’ouverture de la directe, « Envoyer un message » est marqué occupé', async () => {
    const { screen } = await renderAt('/amis', 1440, 900, {
      openDirect: () => new Promise(() => undefined),
    })
    const button = screen.getByRole('button', {
      name: `Envoyer un message — ${isolate('Inès Côté')}`,
    })

    await button.click()

    await expect.element(button).toHaveAttribute('aria-busy', 'true')
    await expect
      .element(
        screen.getByRole('button', { name: `Envoyer un message — ${isolate('Camille Tremblay')}` }),
      )
      .not.toHaveAttribute('aria-busy')
  })

  it('FRD-21 : l’alerte d’un refus s’efface quand une autre action commence', async () => {
    const { screen } = await renderAt('/amis', 390, 844, {
      openDirect: () => Promise.reject(new ApiError(403, 'NOT_FRIENDS')),
    })
    await screen
      .getByRole('button', { name: `Envoyer un message — ${isolate('Inès Côté')}` })
      .click()
    await expect.element(screen.getByRole('alert')).toBeVisible()

    await screen.getByRole('button', { name: 'Ajouter un ami' }).click()

    await expect
      .element(
        screen.getByText(
          'Vous ne pouvez ajouter que vos amis. Leur liste vient d’être mise à jour.',
        ),
      )
      .not.toBeInTheDocument()
  })

  it('FRD-10, WCAG 2.4.3 : « Effacer la recherche » rend le focus au champ de recherche', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)
    const search = screen.getByRole('searchbox', { name: 'Rechercher un ami' })
    await search.fill('zz')

    await screen.getByRole('button', { name: 'Effacer la recherche' }).click()

    await expect.element(search).toHaveFocus()
  })
})
