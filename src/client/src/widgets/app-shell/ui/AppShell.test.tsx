import { LoginMethodsApiProvider } from '@/entities/account'
import { AuthorityApiProvider } from '@/entities/authority'
import { OAuthProvidersApiProvider } from '@/entities/oauth-provider'
import { PasswordBlocklistProvider } from '@/entities/password'
import { useLock } from '@/features/lock-screen'
import { ReauthApiProvider } from '@/features/reauthenticate'
import { useOfflineQueue } from '@/features/send-message'
import { KeyStoreProvider } from '@/entities/keyring'
import { type IMessagesApi, MessagesApiProvider } from '@/entities/message'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { ApiError, rememberScreenLock } from '@/shared/lib'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { type Conversation, ConversationsApiProvider } from '@/entities/conversation'
import { FriendsApiProvider, type ReceivedRequest } from '@/entities/friend'
import {
  type Account,
  type IRealtimeApi,
  RealtimeApiProvider,
  type RealtimeListener,
  SessionApiProvider,
} from '@/entities/session'
import { AppShell } from './AppShell'

const ACTIVE: Account = {
  id: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin.dupont',
  displayName: 'Valentin Dupont',
  email: 'valentin@uqac.ca',
  status: 'ACTIVE',
  verification: null,
  totpEnabled: false,
  recoveryCodesLeft: 0,
}

function received(count: number): ReceivedRequest[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `0193a1b2-0000-7000-8000-${String(i).padStart(12, '0')}`,
    userId: `0192f7a1-0000-7000-8000-${String(i).padStart(12, '0')}`,
    username: `ami.${String(i)}`,
    displayName: 'Ami',
    createdAt: new Date(0),
  }))
}

const never = () => Promise.reject(new Error('non attendu'))

// TRN-10 : connexions temps réel ouvertes par la coque, et leurs écouteurs.
const listeners: RealtimeListener[] = []
const messages: IMessagesApi = {
  history: () => Promise.resolve({ items: [], next: null }),
  certificate: () => Promise.resolve(undefined),
  receipts: () => Promise.resolve([]),
  groupOps: () => Promise.resolve({ items: [], next: null }),
  userKeys: () => Promise.resolve(undefined),
}

const refuse = () => Promise.reject(new Error('non attendu'))
// Le type vient du fournisseur : une interface de shared/crypto ne s'atteint pas depuis un widget (ADR 0012).
const store: Parameters<typeof KeyStoreProvider>[0]['api'] = {
  loadKeyring: refuse,
  saveKeyring: refuse,
  loadCertificate: refuse,
  loadAuthority: refuse,
  loadContact: () => Promise.resolve(undefined),
  updateContact: refuse,
  loadGroupHead: () => Promise.resolve(undefined),
  advanceGroupHead: () => Promise.resolve(),
  close: () => undefined,
}

const realtime: IRealtimeApi = {
  connect: (listener) => {
    listeners.push(listener)
    return () => undefined
  },
  send: () => Promise.reject(new Error('hors ligne')),
}

/** Une conversation et ses non-lus (CNV-04). */
function conversationWith(unreadCount: number, index: number): Conversation {
  return {
    id: `0193a1b2-0000-7000-8000-${String(index).padStart(12, '0')}`,
    type: 'GROUP',
    name: 'Groupe',
    members: [],
    createdAt: new Date(0),
    lastServerSeq: 0,
    lastSenderSeq: null,
    memberships: [],
    lastEnvelope: null,
    unreadCount,
    left: false,
  }
}

/** Écran des paramètres de substitution : « Verrouiller maintenant » (ACC-05, ADR 0056 décision 4). */
/** MSG-10 : un écran qui met un message en file, comme le composeur hors ligne. */
function QueueStandIn() {
  const { enqueue } = useOfflineQueue()
  return (
    <button
      type="button"
      onClick={() => {
        enqueue('0193a1b2-0000-7000-8000-0000000000aa', 'Plus tard')
      }}
    >
      Écrire hors ligne
    </button>
  )
}

function SettingsStandIn() {
  const { lock } = useLock()
  return (
    <>
      <h1>Paramètres</h1>
      <p>Écran des paramètres</p>
      <button type="button" onClick={lock}>
        Verrouiller maintenant
      </button>
    </>
  )
}

/** ADR 0062 (décision 2) : un écran plus haut que l'écran, qui défile dans sa propre zone, comme le fil. */
function LongStandIn() {
  return (
    <div data-testid="zone" className="min-h-0 flex-1 overflow-y-auto">
      {Array.from({ length: 120 }, (_, index) => (
        <p key={index}>Message {index}</p>
      ))}
    </div>
  )
}

let reauthenticate: (password: string) => Promise<void> = () => Promise.resolve()

async function renderAt(
  path: string,
  width: number,
  height: number,
  invitations: number | (() => number) = 0,
  onRead: () => void = () => undefined,
  unread: () => readonly number[] = () => [],
) {
  await page.viewport(width, height)
  const router = createMemoryRouter(
    [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <p>Accueil</p> },
          { path: '/parametres', element: <SettingsStandIn /> },
          { path: '/amis', element: <p>Écran des amis</p> },
          { path: '/file', element: <QueueStandIn /> },
          { path: '/long', element: <LongStandIn /> },
        ],
      },
    ],
    { initialEntries: [path] },
  )
  const screen = await render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionApiProvider
        api={{ me: () => Promise.resolve(ACTIVE), reloadCsrf: () => Promise.resolve() }}
      >
        <FriendsApiProvider
          api={{
            friends: never,
            sentRequests: never,
            receivedRequests: () => {
              onRead()
              const count = typeof invitations === 'function' ? invitations() : invitations
              return Promise.resolve({ items: received(count), next: null })
            },
          }}
        >
          <ConversationsApiProvider
            api={{
              list: () => Promise.resolve({ items: unread().map(conversationWith), next: null }),
              get: () => Promise.reject(new Error('non attendu')),
            }}
          >
            <RealtimeApiProvider api={realtime}>
              <AuthorityApiProvider
                api={{
                  fetchAuthority: never,
                  fetchRevocationList: never,
                  fetchTreeHead: never,
                  fetchInclusion: never,
                  fetchConsistency: never,
                }}
              >
                <MessagesApiProvider api={messages}>
                  <KeyStoreProvider api={store}>
                    <PasswordBlocklistProvider api={{ load: () => Promise.resolve([]) }}>
                      <LoginMethodsApiProvider
                        api={{
                          loginMethods: () =>
                            Promise.resolve({ passwordSet: true, providers: [], identities: [] }),
                        }}
                      >
                        <OAuthProvidersApiProvider api={{ providers: () => Promise.resolve([]) }}>
                          <ReauthApiProvider
                            api={{
                              reauthenticate: (password) => reauthenticate(password),
                              reauthenticateWithCode: never,
                            }}
                          >
                            <RouterProvider router={router} />
                          </ReauthApiProvider>
                        </OAuthProvidersApiProvider>
                      </LoginMethodsApiProvider>
                    </PasswordBlocklistProvider>
                  </KeyStoreProvider>
                </MessagesApiProvider>
              </AuthorityApiProvider>
            </RealtimeApiProvider>
          </ConversationsApiProvider>
        </FriendsApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>,
  )
  return { router, screen }
}

describe('ACC-03, ADR 0035 (point 3) : navigation principale', () => {
  afterEach(async () => {
    await page.viewport(1280, 800)
  })

  it('ACC-03, ADR 0035 : ordinateur, rail de 88 px avec libellés ; Paramètres est la page courante', async () => {
    const { screen } = await renderAt('/parametres', 1440, 900)

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    await expect.element(nav).toBeVisible()
    expect(nav.element().getBoundingClientRect().width).toBe(88)
    await expect
      .element(nav.getByRole('link', { name: 'Paramètres' }))
      .toHaveAttribute('aria-current', 'page')
    await expect
      .element(nav.getByRole('link', { name: 'Conversations' }))
      .not.toHaveAttribute('aria-current')
    await expect.element(nav.getByText('Paramètres', { exact: true })).toBeVisible()
    await expect.element(nav.getByRole('link', { name: 'Amis' })).toHaveAttribute('href', '/amis')
    await expect.element(nav.getByRole('link', { name: 'SEAL' })).toHaveAttribute('href', '/')
    await expect.element(screen.getByText('Écran des paramètres')).toBeVisible()
  })

  it('ACC-03, ADR 0035 : « Mon profil » montre les initiales du nom affiché et mène aux paramètres', async () => {
    const { router, screen } = await renderAt('/', 1440, 900)

    const profile = screen.getByRole('link', { name: 'Mon profil' })
    await expect.element(profile).toHaveTextContent('VD')
    await profile.click()
    expect(router.state.location.pathname).toBe('/parametres')
  })

  it('ACC-03, ADR 0035 : tablette, rail de 72 px sans libellés visibles, mais nommés', async () => {
    const { screen } = await renderAt('/', 820, 1180)

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    expect(nav.element().getBoundingClientRect().width).toBe(72)
    await expect
      .element(nav.getByRole('link', { name: 'Conversations' }))
      .toHaveAttribute('aria-current', 'page')
    await expect.element(nav.getByText('Conversations', { exact: true })).not.toBeVisible()
  })

  it('FRD-04, ADR 0038 : Amis entre Conversations et Paramètres, avec la pastille des invitations reçues', async () => {
    const { screen } = await renderAt('/', 1440, 900, 2)

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    const friends = nav.getByRole('link', { name: 'Amis, 2 invitations' })
    await expect.element(friends).toBeVisible()
    expect(friends.element().textContent).toBe('Amis2')
    const names = nav
      .getByRole('link')
      .elements()
      .map((link) => link.getAttribute('aria-label'))
    expect(names.slice(1, 4)).toEqual(['Conversations', 'Amis, 2 invitations', 'Paramètres'])
  })

  it.each([
    [[2, 0, 7], 'Conversations, 9 non lus', 'Conversations9'],
    [[1], 'Conversations, 1 non lu', 'Conversations1'],
    [[0], 'Conversations', 'Conversations'],
  ] as const)(
    'CNV-04, maquettes Conv-Tablette et Amis-Tablette : la pastille de Conversations somme les non-lus %j',
    async (counts, name, text) => {
      const { screen } = await renderAt('/parametres', 1440, 900, 0, undefined, () => counts)

      const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
      const entry = nav.getByRole('link', { name, exact: true })
      await expect.element(entry).toBeVisible()
      await expect.poll(() => entry.element().textContent).toBe(text)
    },
  )

  it('FRD-04, ADR 0038 : une invitation au singulier ; au-delà de 99, « 99+ »', async () => {
    const one = await renderAt('/', 820, 1180, 1)
    await expect.element(one.screen.getByRole('link', { name: 'Amis, 1 invitation' })).toBeVisible()
    await one.screen.unmount()

    const many = await renderAt('/', 820, 1180, 120)
    const link = many.screen.getByRole('link', { name: 'Amis, 120 invitations' })
    await expect.element(link).toBeVisible()
    expect(link.element().textContent).toContain('99+')
  })

  it('FRD-04, TRN-10 : la coque ouvre une connexion ; une trame friend.request met la pastille à jour sans attendre', async () => {
    listeners.length = 0
    let count = 1
    const { screen } = await renderAt('/', 1440, 900, () => count)
    await expect.element(screen.getByRole('link', { name: 'Amis, 1 invitation' })).toBeVisible()

    count = 2
    window.dispatchEvent(new KeyboardEvent('keydown'))
    listeners
      .at(-1)
      ?.onEvent({ type: 'friend.request', requestId: '0193a1b2-0000-7000-8000-000000000009' })

    await expect.element(screen.getByRole('link', { name: 'Amis, 2 invitations' })).toBeVisible()
    expect(listeners).toHaveLength(1)
  })

  it('TRN-15, ADR 0044 (décision 6), maquette Etats : coupure → « Reconnexion… », rétablissement → « Connexion rétablie », sans requête', async () => {
    let reads = 0
    const { screen } = await renderAt('/', 1440, 900, 0, () => {
      reads += 1
    })
    await expect.element(screen.getByText('Accueil')).toBeVisible()
    const before = reads
    await expect.element(screen.getByText('Reconnexion…')).not.toBeInTheDocument()

    listeners.at(-1)?.onStatus('cut')
    await expect.element(screen.getByRole('status').getByText('Reconnexion…')).toBeVisible()
    listeners.at(-1)?.onStatus('restored')
    await expect.element(screen.getByRole('status').getByText('Connexion rétablie')).toBeVisible()

    expect(screen.getByText('Reconnexion…').query()).toBeNull()
    expect(reads).toBe(before)
  })

  it('MSG-10, ADR 0056 (décision 8), maquette Etats : un message en attente remplace « Reconnexion… » par « Hors ligne », et avertit à la fermeture', async () => {
    const { screen } = await renderAt('/file', 1440, 900)
    await expect.element(screen.getByRole('button', { name: 'Écrire hors ligne' })).toBeVisible()
    listeners.at(-1)?.onStatus('cut')
    await expect.element(screen.getByRole('status').getByText('Reconnexion…')).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: 'Écrire hors ligne' }))

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(
        'Hors ligne — vos messages partiront à la reconnexion. Gardez cet onglet ouvert.',
      )
    expect(screen.getByText('Reconnexion…').query()).toBeNull()
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
  })

  it('FRD-04, ADR 0038 : téléphone, la barre du bas nomme l’entrée Amis avec ses invitations', async () => {
    const { screen } = await renderAt('/', 390, 844, 1)

    const bar = screen.getByRole('navigation', { name: 'Navigation principale' })
    await expect.element(bar.getByRole('link', { name: 'Amis, 1 invitation' })).toBeVisible()
  })

  it('FRD-10, ADR 0038 (point 5) : sur /amis, l’entrée Amis est la page courante', async () => {
    const { screen } = await renderAt('/amis', 1440, 900)

    await expect
      .element(screen.getByRole('link', { name: 'Amis', exact: true }))
      .toHaveAttribute('aria-current', 'page')
  })

  it('ACC-03, ADR 0038 : téléphone, barre du bas en trois colonnes ; aller aux paramètres', async () => {
    const { router, screen } = await renderAt('/', 390, 844)

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' })
    const bar = nav.element().getBoundingClientRect()
    expect(bar.height).toBe(64)
    expect(Math.round(bar.bottom)).toBe(844)
    expect(nav.getByRole('link').elements()).toHaveLength(3)
    const widths = nav
      .getByRole('link')
      .elements()
      .map((link) => Math.round(link.getBoundingClientRect().width))
    expect(widths).toEqual([130, 130, 130])
    await nav.getByRole('link', { name: 'Paramètres' }).click()
    expect(router.state.location.pathname).toBe('/parametres')
    await expect
      .element(nav.getByRole('link', { name: 'Paramètres' }))
      .toHaveAttribute('aria-current', 'page')
  })

  it('ACC-03, ADR 0035 : téléphone, une sous-page des paramètres retire la barre du bas', async () => {
    const { screen } = await renderAt('/parametres?section=compte', 390, 844)

    await expect.element(screen.getByText('Écran des paramètres')).toBeVisible()
    expect(
      screen.getByRole('navigation', { name: 'Navigation principale' }).elements(),
    ).toHaveLength(0)
  })

  it('ACC-03, ADR 0035 : une valeur de section inconnue n’est pas une sous-page ; la barre du bas reste', async () => {
    const { screen } = await renderAt('/parametres?section=inconnue', 390, 844)

    await expect.element(screen.getByText('Écran des paramètres')).toBeVisible()
    await expect
      .element(screen.getByRole('navigation', { name: 'Navigation principale' }))
      .toBeVisible()
  })

  it('CNV-04, ADR 0041 (point 1), maquette Conv-Telephone-Fil : un fil ouvert sur téléphone retire la barre du bas', async () => {
    const { screen } = await renderAt(
      '/?conversation=0193a1b2-0000-7000-8000-000000000001',
      390,
      844,
    )

    await expect.element(screen.getByText('Accueil')).toBeVisible()
    expect(
      screen.getByRole('navigation', { name: 'Navigation principale' }).elements(),
    ).toHaveLength(0)
  })

  it('CNV-04, ADR 0041 (point 1) : un identifiant de conversation mal formé n’ouvre rien ; la barre du bas reste', async () => {
    const { screen } = await renderAt('/?conversation=pas-un-uuid', 390, 844)

    await expect
      .element(screen.getByRole('navigation', { name: 'Navigation principale' }))
      .toBeVisible()
  })
})

describe('ACC-05, ADR 0056 (décision 4) : verrouillage', () => {
  afterEach(async () => {
    reauthenticate = () => Promise.resolve()
    rememberScreenLock(false)
    await page.viewport(1280, 800)
  })

  it('ACC-05 : verrouillé, la page quitte le DOM et la ré-authentification s’ouvre ; « Annuler » laisse verrouillé', async () => {
    const { screen } = await renderAt('/parametres', 1440, 900)

    await screen.getByRole('button', { name: 'Verrouiller maintenant' }).click()

    await expect
      .element(screen.getByRole('dialog', { name: 'Confirmez votre identité' }))
      .toBeVisible()
    expect(document.body.textContent).not.toContain('Écran des paramètres')
    expect(
      screen.getByRole('navigation', { name: 'Navigation principale' }).elements(),
    ).toHaveLength(0)
    await screen.getByRole('button', { name: 'Annuler' }).click()

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'SEAL est verrouillé' }))
      .toBeVisible()
    await expect.element(screen.getByText('Confirmez votre identité pour reprendre.')).toBeVisible()
    expect(document.body.textContent).not.toContain('Écran des paramètres')
    await screen.getByRole('button', { name: 'Déverrouiller' }).click()
    await expect
      .element(screen.getByRole('dialog', { name: 'Confirmez votre identité' }))
      .toBeVisible()
  })

  it('ACC-05 : un mot de passe refusé laisse verrouillé ; seule une ré-authentification réussie rouvre la page', async () => {
    reauthenticate = (password) =>
      password === 'bonne phrase'
        ? Promise.resolve()
        : Promise.reject(new ApiError(401, 'INVALID_CREDENTIALS'))
    const { screen } = await renderAt('/parametres', 1440, 900)
    await screen.getByRole('button', { name: 'Verrouiller maintenant' }).click()
    const dialog = screen.getByRole('dialog', { name: 'Confirmez votre identité' })

    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('mauvaise phrase')
    await dialog.getByRole('button', { name: 'Confirmer' }).click()
    await expect.element(dialog.getByText('Mot de passe incorrect.')).toBeVisible()
    expect(document.body.textContent).not.toContain('Écran des paramètres')
    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('bonne phrase')
    await dialog.getByRole('button', { name: 'Confirmer' }).click()

    await expect.element(screen.getByText('Écran des paramètres')).toBeVisible()
    await expect
      .element(screen.getByRole('navigation', { name: 'Navigation principale' }))
      .toBeVisible()
  })

  it('ACC-05, ADR 0056 (décision 17) : au verrou, le dialogue parle de reprendre, pas d’une action protégée', async () => {
    const { screen } = await renderAt('/parametres', 1440, 900)

    await screen.getByRole('button', { name: 'Verrouiller maintenant' }).click()

    const dialog = screen.getByRole('dialog', { name: 'Confirmez votre identité' })
    await expect.element(dialog.getByText('SEAL est verrouillé.')).toBeVisible()
    await expect
      .element(dialog.getByText('Saisissez votre mot de passe pour reprendre.'))
      .toBeVisible()
    expect(document.body.textContent).not.toContain('Cette action est protégée.')
    expect(document.body.textContent).not.toContain('La confirmation vaut 10 minutes.')
  })

  it('WCAG 2.4.3 : « Annuler » rend le focus à « Déverrouiller » ; le déverrouillage, au titre de la page', async () => {
    const { screen } = await renderAt('/parametres', 1440, 900)
    await screen.getByRole('button', { name: 'Verrouiller maintenant' }).click()

    await screen.getByRole('button', { name: 'Annuler' }).click()
    await expect.element(screen.getByRole('button', { name: 'Déverrouiller' })).toHaveFocus()

    await screen.getByRole('button', { name: 'Déverrouiller' }).click()
    const dialog = screen.getByRole('dialog', { name: 'Confirmez votre identité' })
    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('bonne phrase')
    await dialog.getByRole('button', { name: 'Confirmer' }).click()
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Paramètres' }))
      .toHaveFocus()
  })

  it('ACC-05, ADR 0056 (décision 10) : un rechargement garde le verrou ; seule la ré-authentification le lève', async () => {
    const first = await renderAt('/parametres', 1440, 900)
    await first.screen.getByRole('button', { name: 'Verrouiller maintenant' }).click()
    await expect
      .element(first.screen.getByRole('dialog', { name: 'Confirmez votre identité' }))
      .toBeVisible()
    await first.screen.unmount()

    const reloaded = await renderAt('/parametres', 1440, 900)
    const dialog = reloaded.screen.getByRole('dialog', { name: 'Confirmez votre identité' })
    await expect.element(dialog).toBeVisible()
    expect(document.body.textContent).not.toContain('Écran des paramètres')
    await dialog.getByLabelText('Mot de passe', { exact: true }).fill('bonne phrase')
    await dialog.getByRole('button', { name: 'Confirmer' }).click()
    await expect.element(reloaded.screen.getByText('Écran des paramètres')).toBeVisible()
    await reloaded.screen.unmount()

    const again = await renderAt('/parametres', 1440, 900)
    await expect.element(again.screen.getByText('Écran des paramètres')).toBeVisible()
  })
})

/** La coque : l'élément qui contient la zone de contenu de l'écran. */
function shellOf(zone: Element): Element | null {
  return zone.parentElement?.parentElement ?? null
}

describe('CNV-05, ADR 0062 (décisions 2 et 4), maquettes Conv-Ordinateur et Conv-Telephone-Fil : cadre à hauteur d’écran', () => {
  afterEach(async () => {
    await page.viewport(1280, 800)
    delete document.documentElement.dataset['textSize']
  })

  it.each([
    [1440, 900],
    [820, 1180],
    [390, 844],
  ])(
    'CNV-05 : à %i × %i, la coque tient dans l’écran et l’écran défile dans sa propre zone',
    async (width, height) => {
      const { screen } = await renderAt('/long', width, height)
      const zone = screen.getByTestId('zone')
      await expect.element(zone).toBeInTheDocument()

      const box = zone.element()
      expect(box.getBoundingClientRect().bottom).toBeLessThanOrEqual(height)
      expect(box.scrollHeight).toBeGreaterThan(box.clientHeight)
      // La coque ne grandit pas avec son contenu : rien ne la fait défiler.
      expect(shellOf(box)?.getBoundingClientRect().height).toBe(height)
    },
  )

  it('CNV-05 : sur téléphone, la barre du bas reste entière à l’écran, sous la zone qui défile', async () => {
    const { screen } = await renderAt('/long', 390, 844)
    const zone = screen.getByTestId('zone')
    await expect.element(zone).toBeInTheDocument()

    const bar = screen.getByRole('navigation', { name: 'Navigation principale' }).element()
    const barBox = bar.getBoundingClientRect()
    expect(barBox.bottom).toBeLessThanOrEqual(844)
    expect(barBox.top).toBeGreaterThanOrEqual(zone.element().getBoundingClientRect().bottom - 1)
  })

  it('CNV-05, ADR 0062 (décision 4) : sous 640 px de haut (téléphone en paysage), la coque garde 640 px et tout reste atteignable', async () => {
    const { screen } = await renderAt('/long', 740, 360)
    const zone = screen.getByTestId('zone')
    await expect.element(zone).toBeInTheDocument()

    const shell = shellOf(zone.element())
    expect(shell?.getBoundingClientRect().height).toBe(640)
    // Le document défile jusqu'au bas de la coque : rien n'est coupé.
    expect(document.documentElement.scrollHeight).toBeGreaterThanOrEqual(640)
  })

  it('ACC-05, ADR 0062 (décision 5) : en « Grande », chaque libellé de la barre tient dans son lien', async () => {
    document.documentElement.dataset['textSize'] = 'large'
    const { screen } = await renderAt('/long', 1440, 900)
    await expect.element(screen.getByTestId('zone')).toBeInTheDocument()

    const links = screen
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link')
      .elements()
      .filter((link) => link.querySelector('span') !== null)
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) {
      for (const label of link.querySelectorAll('span')) {
        expect(label.scrollWidth).toBeLessThanOrEqual(link.clientWidth)
      }
    }
  })
})
