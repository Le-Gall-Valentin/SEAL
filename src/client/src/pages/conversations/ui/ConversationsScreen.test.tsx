import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import {
  type Conversation,
  ConversationsApiProvider,
  type IConversationsApi,
  ReadPointerApiProvider,
} from '@/entities/conversation'
import { AuthorityApiProvider } from '@/entities/authority'
import { FriendsApiProvider } from '@/entities/friend'
import { KeyStoreProvider } from '@/entities/keyring'
import {
  GroupOpSignerProvider,
  type IGroupOpSigner,
  type IMessagesApi,
  MessagesApiProvider,
} from '@/entities/message'
import { AddMembersApiProvider } from '@/features/add-group-members'
import { CreateGroupApiProvider } from '@/features/create-group'
import { LeaveGroupApiProvider } from '@/features/leave-group'
import { RemoveMemberApiProvider } from '@/features/remove-group-member'
import { RenameGroupApiProvider } from '@/features/rename-group'
import { SendMessageApiProvider } from '@/features/send-message'
import { SendReceiptsApiProvider } from '@/features/send-receipts'
import { StartDirectApiProvider } from '@/features/start-direct-conversation'
import { ApiError, NetworkError } from '@/shared/lib'
import { ConversationsScreen } from './ConversationsScreen'

const ME = 'me'
const never = () => Promise.reject(new Error('non attendu'))
// CNV-04 : le moteur des messages (aperçus, fil) est éprouvé dans l'entité message ; ici, rien à ouvrir.
const MESSAGES: IMessagesApi = {
  history: () => Promise.resolve({ items: [], next: null }),
  certificate: () => Promise.resolve(undefined),
  receipts: () => Promise.resolve([]),
  groupOps: () => Promise.resolve({ items: [], next: null }),
  userKeys: () => Promise.resolve(undefined),
}
// Le type vient du fournisseur : une interface de shared/crypto ne s'atteint pas depuis une page (ADR 0012).
type Store = Parameters<typeof KeyStoreProvider>[0]['api']
type Contact = NonNullable<Awaited<ReturnType<Store['loadContact']>>>
const STORE: Store = {
  loadKeyring: () => Promise.resolve(undefined),
  saveKeyring: never,
  loadCertificate: never,
  loadAuthority: never,
  loadContact: () => Promise.resolve(undefined),
  updateContact: never,
  loadGroupHead: () => Promise.resolve(undefined),
  advanceGroupHead: () => Promise.resolve(),
  close: () => undefined,
}
const member = (
  userId: string,
  username: string,
  displayName: string,
  role: 'ADMIN' | 'MEMBER' = 'MEMBER',
) => ({
  userId,
  username,
  displayName,
  role,
  deleted: false,
})
const SKI: Conversation = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  type: 'GROUP',
  name: 'Ski du dimanche',
  members: [member(ME, 'moi', 'Moi', 'ADMIN'), member('u1', 'camille.t', 'Camille Tremblay')],
  createdAt: new Date('2026-11-20T00:00:00Z'),
  lastServerSeq: 0,
  lastSenderSeq: null,
  memberships: [],
  lastEnvelope: null,
  unreadCount: 0,
  left: false,
}
const RAQUETTE: Conversation = {
  ...SKI,
  id: '0193a1b2-0000-7000-8000-000000000002',
  name: 'Raquette au fjord',
}

/** KEY-52 : la clé d'un contact déjà vue par l'appareil, `changed` si une nouvelle attend (KEY-51). */
function contact(userId: string, changed = false): Contact {
  return {
    ownerId: ME,
    userId,
    certSerial: new Uint8Array(16).fill(1),
    ikPublic: new Uint8Array(32).fill(2),
    notBefore: 0,
    firstSeenAt: 0,
    verifiedAt: null,
    pending: changed
      ? {
          certSerial: new Uint8Array(16).fill(3),
          ikPublic: new Uint8Array(32).fill(4),
          notBefore: 0,
          seenAt: 1,
        }
      : null,
    formerIkPublics: [],
  }
}

const MATHIS: Conversation = {
  ...SKI,
  id: '0193a1b2-0000-7000-8000-000000000003',
  type: 'DIRECT',
  name: null,
  members: [member(ME, 'moi', 'Moi'), member('u2', 'mathis_b', 'Mathis Bouchard')],
}

interface Fakes {
  readonly contacts?: readonly Contact[]
  readonly get?: IConversationsApi['get']
  readonly list?: IConversationsApi['list']
  readonly leave?: (conversationId: string) => Promise<void>
}

async function renderAt(
  entry: string | { readonly pathname: string; readonly search?: string; readonly state: unknown },
  width: number,
  fakes: Fakes | IConversationsApi['get'] = {},
) {
  const {
    get = () => Promise.resolve(SKI),
    list = () => Promise.resolve({ items: [SKI], next: null }),
    leave = never,
    contacts = [],
  } = typeof fakes === 'function' ? { get: fakes } : fakes
  const store: Store = {
    ...STORE,
    loadContact: (_owner, userId) =>
      Promise.resolve(contacts.find((known) => known.userId === userId)),
  }
  await page.viewport(width, 900)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const conversations: IConversationsApi = { list, get }
  const router = createMemoryRouter([{ path: '/', element: <ConversationsScreen me={ME} /> }], {
    initialEntries: [entry],
  })
  const screen = await render(
    <QueryClientProvider client={client}>
      <ConversationsApiProvider api={conversations}>
        <FriendsApiProvider
          api={{
            friends: () => Promise.resolve({ items: [], next: null }),
            receivedRequests: () => Promise.resolve({ items: [], next: null }),
            sentRequests: () => Promise.resolve({ items: [], next: null }),
          }}
        >
          <StartDirectApiProvider api={{ openDirect: never }}>
            <CreateGroupApiProvider api={{ createGroup: never }}>
              <AddMembersApiProvider api={{ admit: never }}>
                <RenameGroupApiProvider api={{ rename: never }}>
                  <RemoveMemberApiProvider api={{ exclude: never }}>
                    <LeaveGroupApiProvider api={{ leave }}>
                      <MessagesApiProvider api={MESSAGES}>
                        <KeyStoreProvider api={store}>
                          <AuthorityApiProvider
                            api={{
                              fetchAuthority: never,
                              fetchRevocationList: never,
                              fetchTreeHead: never,
                              fetchInclusion: never,
                              fetchConsistency: never,
                            }}
                          >
                            <SendMessageApiProvider
                              api={{ transmit: never, typing: () => Promise.resolve() }}
                            >
                              <ReadPointerApiProvider api={{ markRead: never }}>
                                <SendReceiptsApiProvider api={{ send: never }}>
                                  <GroupOpSignerProvider api={SIGNER}>
                                    <RouterProvider router={router} />
                                  </GroupOpSignerProvider>
                                </SendReceiptsApiProvider>
                              </ReadPointerApiProvider>
                            </SendMessageApiProvider>
                          </AuthorityApiProvider>
                        </KeyStoreProvider>
                      </MessagesApiProvider>
                    </LeaveGroupApiProvider>
                  </RemoveMemberApiProvider>
                </RenameGroupApiProvider>
              </AddMembersApiProvider>
            </CreateGroupApiProvider>
          </StartDirectApiProvider>
        </FriendsApiProvider>
      </ConversationsApiProvider>
    </QueryClientProvider>,
  )
  return Object.assign(screen, { router })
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
  create: () => Promise.reject(new Error('non attendu')),
}

describe('pages/conversations : écran Conversations (CNV-04, ADR 0041)', () => {
  afterEach(async () => {
    await page.viewport(1280, 800)
  })

  it('CNV-04, maquette Conv-Telephone-Liste : une ligne longue se tronque, sans défilement horizontal', async () => {
    const long = { ...SKI, name: 'Raquetteaufjordetrandonnéehivernalesurlesmontsvalin' }
    const screen = await renderAt('/', 390, {
      list: () => Promise.resolve({ items: [long], next: null }),
    })

    await expect.element(screen.getByRole('link', { name: /Raquetteaufjord/u })).toBeVisible()
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390)
  })

  it('CNV-04, maquette Etats : sur ordinateur, la liste et « Vos conversations sont scellées » sans conversation choisie', async () => {
    const screen = await renderAt('/', 1440)

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toBeVisible()
    await expect.element(screen.getByRole('link', { name: 'Ski du dimanche' })).toBeVisible()
    await expect
      .element(screen.getByRole('heading', { name: 'Vos conversations sont scellées' }))
      .toBeVisible()
  })

  it('CNV-04, ADR 0041 (point 1) : /?conversation={id} ouvre la conversation, avec ses infos à droite sur ordinateur', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440)

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('complementary', { name: 'Infos du groupe' }))
      .toBeVisible()
    await screen.getByRole('button', { name: 'Infos du groupe' }).click()
    await expect
      .element(screen.getByRole('complementary', { name: 'Infos du groupe' }))
      .not.toBeInTheDocument()
  })

  it('CNV-04, maquettes Conv-Telephone-Liste et Conv-Telephone-Fil : sur téléphone, la liste ou le fil, et « Retour »', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 390)

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .not.toBeInTheDocument()
    await screen.getByRole('button', { name: 'Retour' }).click()

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .not.toBeInTheDocument()
  })

  it('CNV-06, ADR 0041 (point 4) : une conversation disparue (404) ramène à la liste avec l’alerte', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 390, () =>
      Promise.reject(new ApiError(404, 'NOT_FOUND')),
    )

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Cette conversation n’est plus disponible.')
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toBeVisible()
  })

  it('CNV-01 : « Nouvelle conversation » ouvre le dialogue', async () => {
    const screen = await renderAt('/', 1440)

    await screen.getByRole('button', { name: 'Nouvelle conversation' }).first().click()

    await expect
      .element(screen.getByRole('dialog', { name: 'Nouvelle conversation' }))
      .toBeVisible()
  })

  it('CNV-06, ADR 0041 (point 4) : une conversation disparue ramène l’adresse à la liste, avec l’alerte', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440, () =>
      Promise.reject(new ApiError(404, 'NOT_FOUND')),
    )

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Cette conversation n’est plus disponible.')
    await expect.poll(() => screen.router.state.location.search).toBe('')
  })

  it('CNV-06, ADR 0041 (point 4) : une directe dont l’autre compte n’est plus actif ramène aussi à la liste', async () => {
    const alone: Conversation = {
      ...SKI,
      type: 'DIRECT',
      name: null,
      members: [member(ME, 'moi', 'Moi')],
    }
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440, () => Promise.resolve(alone))

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Cette conversation n’est plus disponible.')
    await expect.poll(() => screen.router.state.location.search).toBe('')
  })

  it('ACC-07, ADR 0061 (décision 8) : la directe d’un compte supprimé reste ouverte, en lecture seule, sans composeur', async () => {
    const orphan: Conversation = {
      ...SKI,
      type: 'DIRECT',
      name: null,
      members: [
        member(ME, 'moi', 'Moi'),
        { userId: 'u2', username: '', displayName: '', role: 'MEMBER', deleted: true },
      ],
    }
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440, () => Promise.resolve(orphan))

    await expect.element(screen.getByRole('heading', { name: 'Compte supprimé' })).toBeVisible()
    await expect
      .element(screen.getByText('Cette conversation n’est plus disponible.'))
      .toBeVisible()
    expect(screen.router.state.location.search).toBe(`?conversation=${SKI.id}`)
    expect(screen.getByRole('textbox', { name: /Écrire à/ }).elements()).toHaveLength(0)
    expect(screen.getByRole('button', { name: /comparer les empreintes/ }).elements()).toHaveLength(
      0,
    )
  })

  it('ADR 0061 (décision 10) : sur téléphone, « Retour » revient dans l’historique ; le retour suivant ne rouvre pas le fil', async () => {
    const screen = await renderAt('/', 390)
    await screen.getByRole('link', { name: /Ski du dimanche/ }).click()
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .toBeVisible()

    await screen.getByRole('button', { name: 'Retour' }).click()
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toBeVisible()
    await screen.router.navigate(-1)

    expect(screen.router.state.location.search).toBe('')
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .not.toBeInTheDocument()
  })

  it('CNV-06, A10 : sur téléphone, un autre échec propose « Réessayer » et « Retour »', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 390, () =>
      Promise.reject(new NetworkError()),
    )

    await expect.element(screen.getByRole('button', { name: 'Réessayer' })).toBeVisible()
    await screen.getByRole('button', { name: 'Retour' }).click()

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toBeVisible()
  })

  it('GRP-03, WCAG 2.4.3 : quitter un groupe ramène à la liste sans alerte, le focus sur son titre', async () => {
    let left = false
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440, {
      get: () => (left ? Promise.reject(new ApiError(404, 'NOT_FOUND')) : Promise.resolve(SKI)),
      list: () => Promise.resolve({ items: left ? [] : [SKI], next: null }),
      leave: () => {
        left = true
        return Promise.resolve()
      },
    })

    await screen
      .getByRole('complementary')
      .getByRole('button', { name: 'Quitter le groupe' })
      .click()
    await screen.getByRole('alertdialog').getByRole('button', { name: 'Quitter le groupe' }).click()

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Conversations' }))
      .toHaveFocus()
    expect(screen.router.state.location.search).toBe('')
    expect(screen.getByText('Cette conversation n’est plus disponible.').elements()).toHaveLength(0)

    // Réinvité, l'utilisateur rouvre le même groupe.
    left = false
    await screen.router.navigate(`/?conversation=${SKI.id}`)
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .toBeVisible()
  })

  it('GRP-03, ADR 0061 (décision 10) : sur ordinateur, ouvrir A puis B et quitter B ramène à la liste, jamais à A', async () => {
    let left = false
    const screen = await renderAt('/', 1440, {
      get: (id: string) => Promise.resolve(id === SKI.id ? SKI : RAQUETTE),
      list: () => Promise.resolve({ items: [SKI, RAQUETTE], next: null }),
      leave: () => {
        left = true
        return Promise.resolve()
      },
    })
    await screen.getByRole('link', { name: /Raquette/ }).click()
    await expect
      .element(screen.getByRole('heading', { level: 2, name: RAQUETTE.name ?? '' }))
      .toBeVisible()
    await screen.getByRole('link', { name: /Ski du dimanche/ }).click()
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Ski du dimanche' }))
      .toBeVisible()

    await screen
      .getByRole('complementary')
      .getByRole('button', { name: 'Quitter le groupe' })
      .click()
    await screen.getByRole('alertdialog').getByRole('button', { name: 'Quitter le groupe' }).click()

    await expect.poll(() => left).toBe(true)
    await expect.poll(() => screen.router.state.location.search).toBe('')
    expect(
      screen.getByRole('heading', { level: 2, name: RAQUETTE.name ?? '' }).elements(),
    ).toHaveLength(0)
  })

  it('CNV-06, ADR 0041 (point 4) : l’alerte d’une conversation disparue ne revient pas au rechargement', async () => {
    // Un rechargement garde l'état de l'historique : l'alerte ne doit pas en dépendre.
    const screen = await renderAt({ pathname: '/', state: { conversationGone: true } }, 1440)

    await expect.element(screen.getByRole('link', { name: 'Ski du dimanche' })).toBeVisible()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('CNV-06 : l’alerte d’une conversation disparue s’efface quand une autre s’ouvre', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440, (id) =>
      id === SKI.id ? Promise.reject(new ApiError(404, 'NOT_FOUND')) : Promise.resolve(RAQUETTE),
    )
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Cette conversation n’est plus disponible.')

    await screen.router.navigate(`/?conversation=${RAQUETTE.id}`)

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Raquette au fjord' }))
      .toBeVisible()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('CNV-04, maquette Conv-Tablette : à 820 px, « Infos du groupe » ouvre le tiroir, Échap le ferme et rend le focus', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 820)
    await expect
      .element(screen.getByRole('complementary', { name: 'Infos du groupe' }))
      .not.toBeInTheDocument()
    const info = screen.getByRole('button', { name: 'Infos du groupe' })

    await info.click()
    await expect.element(screen.getByRole('dialog', { name: 'Infos du groupe' })).toBeVisible()
    await expect.element(info).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')

    await expect
      .element(screen.getByRole('dialog', { name: 'Infos du groupe' }))
      .not.toBeInTheDocument()
    await expect.element(info).toHaveFocus()
    await expect.element(info).toHaveAttribute('aria-expanded', 'false')
  })

  it('CNV-04 : à 820 px, le tiroir ouvert se referme quand une autre conversation s’ouvre', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 820, (id) =>
      Promise.resolve(id === SKI.id ? SKI : RAQUETTE),
    )
    await screen.getByRole('button', { name: 'Infos du groupe' }).click()
    await expect.element(screen.getByRole('dialog', { name: 'Infos du groupe' })).toBeVisible()

    await screen.router.navigate(`/?conversation=${RAQUETTE.id}`)

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Raquette au fjord' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('dialog', { name: 'Infos du groupe' }))
      .not.toBeInTheDocument()
  })

  it('CNV-04, WCAG 2.4.3 : « Fermer le panneau » rend le focus à « Infos du groupe »', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440)

    await screen.getByRole('button', { name: 'Fermer le panneau' }).click()

    await expect.element(screen.getByRole('button', { name: 'Infos du groupe' })).toHaveFocus()
  })

  it('KEY-52, ADR 0054 (décision 6), Securite-Ordinateur : la pastille de clé ouvre l’aside, « Fermer le panneau » lui rend le focus', async () => {
    const screen = await renderAt(`/?conversation=${MATHIS.id}`, 1440, {
      get: () => Promise.resolve(MATHIS),
      contacts: [contact('u2')],
    })
    const pill = screen.getByRole('button', { name: /non vérifiée — comparer les empreintes/ })

    await pill.click()

    const aside = screen.getByRole('complementary', { name: 'Sécurité de la conversation' })
    await expect.element(aside).toBeVisible()
    await expect
      .element(aside.getByRole('group', { name: /Clé de .*Mathis Bouchard/ }))
      .toBeVisible()
    await expect.element(pill).toHaveAttribute('aria-expanded', 'true')
    await screen.getByRole('button', { name: 'Fermer le panneau' }).click()
    await expect.element(aside).not.toBeInTheDocument()
    await expect.element(pill).toHaveFocus()
  })

  it('KEY-52, ADR 0054 (décision 6) : à 820 px, le panneau est un tiroir ; Échap le ferme et rend le focus', async () => {
    const screen = await renderAt(`/?conversation=${MATHIS.id}`, 820, {
      get: () => Promise.resolve(MATHIS),
      contacts: [contact('u2')],
    })
    const pill = screen.getByRole('button', { name: /non vérifiée — comparer les empreintes/ })

    await pill.click()
    await expect
      .element(screen.getByRole('dialog', { name: 'Sécurité de la conversation' }))
      .toBeVisible()
    await userEvent.keyboard('{Escape}')

    await expect
      .element(screen.getByRole('dialog', { name: 'Sécurité de la conversation' }))
      .not.toBeInTheDocument()
    await expect.element(pill).toHaveFocus()
  })

  it('KEY-52, ADR 0054 (décision 6) : en groupe, « Comparer les empreintes » remplace les infos par le panneau, qui les rend en se fermant', async () => {
    const screen = await renderAt(`/?conversation=${SKI.id}`, 1440, {
      contacts: [contact('u1', true)],
    })
    await expect
      .element(screen.getByRole('complementary', { name: 'Infos du groupe' }))
      .toBeVisible()

    await screen.getByRole('button', { name: 'Comparer les empreintes' }).click()

    await expect
      .element(screen.getByRole('complementary', { name: 'Sécurité de la conversation' }))
      .toBeVisible()
    expect(screen.getByRole('complementary', { name: 'Infos du groupe' }).query()).toBeNull()
    await screen.getByRole('button', { name: 'Fermer le panneau' }).click()
    await expect
      .element(screen.getByRole('complementary', { name: 'Infos du groupe' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: /modifiée — comparer les empreintes/ }))
      .toHaveFocus()
  })

  it('CNV-04, maquette Etats : pendant la lecture d’une conversation, le squelette du fil', async () => {
    const screen = await renderAt(
      `/?conversation=${SKI.id}`,
      1440,
      () => new Promise(() => undefined),
    )

    await expect
      .element(screen.getByRole('img', { name: 'Fil de messages en cours de chargement' }))
      .toBeVisible()
  })

  it('CNV-04, maquette Etats : sans aucune conversation, pas de « Vos conversations sont scellées » en plus de « Aucune conversation »', async () => {
    const screen = await renderAt('/', 1440, {
      list: () => Promise.resolve({ items: [], next: null }),
    })

    await expect.element(screen.getByRole('heading', { name: 'Aucune conversation' })).toBeVisible()
    await expect
      .element(screen.getByRole('heading', { name: 'Vos conversations sont scellées' }))
      .not.toBeInTheDocument()
  })
})
