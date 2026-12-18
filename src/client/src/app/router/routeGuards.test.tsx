import { focusManager, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { createMemoryRouter, type RouteObject } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { AuthorityApiProvider, type AuthorityView, type IAuthorityApi } from '@/entities/authority'
import { type KeyStatus, KeyStoreProvider } from '@/entities/keyring'
import {
  type Account,
  type ISessionApi,
  SESSION_QUERY_KEY,
  SessionApiProvider,
} from '@/entities/session'
import { LogoutApiProvider } from '@/features/logout'
import type { KeyStore } from '@/shared/crypto'
import { ApiError, NetworkError } from '@/shared/lib'
import { createQueryClient } from '../providers'
import {
  freshKeyStore,
  OTHER_AUTHORITY,
  servingAuthority,
  VECTOR_AUTHORITY,
} from '../testing/authority'
import { ActiveRoute, AnonymousRoute, MfaRoute, PendingRoute } from './routeGuards'

// KEY-02, KEY-33 : l'état des clés, choisi par chaque test, avec la même sémantique que useKeyStatus (testé dans sa
// tranche) ; le dialogue et la restauration sont des doublures, testés dans leur tranche.
const keys = vi.hoisted(() => ({
  status: (): Promise<KeyStatus> => Promise.resolve('ready'),
  waiting: false,
  owners: [] as { readonly userId: string; readonly username: string }[],
}))

vi.mock('@/entities/keyring', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/entities/keyring')>()
  const { useQuery, useQueryClient } = await import('@tanstack/react-query')
  return {
    ...actual,
    useKeyStatus: (owner: { readonly userId: string; readonly username: string }) => {
      keys.owners.push(owner)
      const client = useQueryClient()
      const queryKey = ['keyring', owner.userId]
      const query = useQuery({ queryKey, queryFn: () => keys.status(), gcTime: 0, retry: false })
      return {
        status: query.data,
        failed: query.isError && query.data === undefined,
        waiting: keys.waiting,
        reread: () => {
          void client.resetQueries({ queryKey, exact: true })
        },
      }
    },
  }
})

// KEY-15 : le verdict du contrôle du journal, choisi par chaque test ; le contrôle est testé dans shared/crypto. Le vrai
// hook useTransparencyCheck reste, avec son blocage qui tient pour la page.
const transparency = vi.hoisted(() => ({
  verdict: (): Promise<'logged' | 'unlogged'> => Promise.resolve('logged'),
  owners: [] as string[],
}))

vi.mock('@/shared/crypto', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/crypto')>()),
  checkTransparency: (_store: unknown, ownerId: string) => {
    transparency.owners.push(ownerId)
    return transparency.verdict()
  },
}))

vi.mock('@/features/key-setup', () => ({
  KeySetupDialog: ({ onDone }: { readonly onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      Dialogue de la clé
    </button>
  ),
}))

vi.mock('@/pages/restore-keys', async () => {
  const { useState } = await import('react')
  return {
    RestoreKeysPage: ({
      onRestored,
      stale,
    }: {
      readonly onRestored: () => void
      readonly stale?: boolean
    }) => {
      const [typed, setTyped] = useState('')
      return (
        <>
          <input
            aria-label="clé saisie"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value)
            }}
          />
          <button type="button" onClick={onRestored}>
            {stale === true ? 'Restauration, clé changée' : 'Restauration'}
          </button>
        </>
      )
    },
  }
})

const ACTIVE: Account = {
  id: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin',
  displayName: 'Valentin',
  email: 'valentin@exemple.ca',
  status: 'ACTIVE',
  verification: null,
  totpEnabled: false,
  recoveryCodesLeft: 0,
}
const PENDING: Account = {
  ...ACTIVE,
  status: 'PENDING_EMAIL',
  verification: { codeExpiresAt: null, resendsRemaining: 3 },
}

// Une page qui découvre en cours de route que la session n'existe plus (expirée, révoquée) : /me répond alors 401.
let expired = false
function ExpiringPage() {
  const query = useQuery({
    queryKey: ['donnees'],
    queryFn: () => {
      expired = true
      return Promise.reject(new ApiError(401, 'UNAUTHENTICATED'))
    },
  })
  return <p>{query.isError ? 'Session perdue' : 'Données'}</p>
}

// Une page qui découvre que la session attend le TOTP (activé depuis une autre session) : /me répond alors 403.
let mfaRequired = false
function MfaRequiredPage() {
  const query = useQuery({
    queryKey: ['donnees-mfa'],
    queryFn: () => {
      mfaRequired = true
      return Promise.reject(new ApiError(403, 'MFA_REQUIRED'))
    },
  })
  return <p>{query.isError ? 'Second facteur demandé' : 'Données'}</p>
}

// Un formulaire en cours de saisie, et une relecture de /me (comme au retour du focus) qu'on déclenche à la demande.
function TypingPage() {
  const client = useQueryClient()
  const [value, setValue] = useState('')
  return (
    <>
      <input
        aria-label="saisie"
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
        }}
      />
      <button
        type="button"
        onClick={() => {
          void client.refetchQueries({ queryKey: SESSION_QUERY_KEY })
        }}
      >
        relire
      </button>
    </>
  )
}

const TREE: RouteObject[] = [
  {
    element: <AnonymousRoute />,
    children: [{ path: '/connexion', element: <p>Écran de connexion</p> }],
  },
  {
    element: <PendingRoute />,
    children: [{ path: '/verification-courriel', element: <p>Écran de vérification</p> }],
  },
  {
    element: <MfaRoute />,
    children: [{ path: '/double-authentification', element: <p>Écran du second facteur</p> }],
  },
  // Hors de toute garde, comme /reinitialisation : on peut sortir de la zone du compte actif et y revenir.
  { path: '/libre', element: <p>Libre</p> },
  {
    element: <ActiveRoute />,
    children: [
      { path: '/', element: <p>Accueil</p> },
      { path: '/expire', element: <ExpiringPage /> },
      { path: '/saisie', element: <TypingPage /> },
      { path: '/mfa', element: <MfaRequiredPage /> },
    ],
  },
]

interface AuthorityDoubles {
  readonly authority?: IAuthorityApi
  readonly store?: KeyStore
}

async function renderAt(
  path: string,
  me: () => Promise<Account | null>,
  { authority = servingAuthority(), store }: AuthorityDoubles = {},
) {
  const api: ISessionApi = { me, reloadCsrf: () => Promise.resolve() }
  const keyStore = store ?? (await freshKeyStore())
  const router = createMemoryRouter(TREE, { initialEntries: [path] })
  const screen = await render(
    <QueryClientProvider client={createQueryClient()}>
      <SessionApiProvider api={api}>
        <AuthorityApiProvider api={authority}>
          <KeyStoreProvider api={keyStore}>
            <LogoutApiProvider api={{ logout: () => Promise.resolve() }}>
              <RouterProvider router={router} />
            </LogoutApiProvider>
          </KeyStoreProvider>
        </AuthorityApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>,
  )
  return { router, screen }
}

describe('AUTH-16 : gardes de route selon le compte courant', () => {
  it.each([
    ['/', null, '/connexion', 'Écran de connexion'],
    ['/', PENDING, '/verification-courriel', 'Écran de vérification'],
    ['/', ACTIVE, '/', 'Accueil'],
    ['/connexion', null, '/connexion', 'Écran de connexion'],
    ['/connexion', PENDING, '/verification-courriel', 'Écran de vérification'],
    ['/connexion', ACTIVE, '/', 'Accueil'],
    ['/verification-courriel', null, '/connexion', 'Écran de connexion'],
    ['/verification-courriel', PENDING, '/verification-courriel', 'Écran de vérification'],
    ['/verification-courriel', ACTIVE, '/', 'Accueil'],
  ])('AUTH-16 : %s, compte %o → %s', async (path, account, expected, text) => {
    const { router, screen } = await renderAt(path, () => Promise.resolve(account))

    await expect.element(screen.getByText(text)).toBeVisible()
    expect(router.state.location.pathname).toBe(expected)
  })

  it('A10 : tant que /me n’a pas répondu, aucun écran ne s’affiche', async () => {
    const { screen } = await renderAt('/', () => new Promise<Account | null>(() => undefined))

    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    await expect.element(screen.getByText('Écran de connexion')).not.toBeInTheDocument()
  })

  it('AUTH-53, ADR 0023 : un 401 UNAUTHENTICATED en cours de route ramène à la connexion', async () => {
    expired = false
    const { router, screen } = await renderAt('/expire', () =>
      Promise.resolve(expired ? null : ACTIVE),
    )

    await expect.element(screen.getByText('Écran de connexion')).toBeVisible()
    expect(router.state.location.pathname).toBe('/connexion')
  })

  it.each([
    ['/', 'accueil'],
    ['/connexion', 'connexion'],
    ['/verification-courriel', 'vérification'],
  ])(
    'AUTH-24 : session en attente du TOTP (%s, %s) menée à /double-authentification',
    async (path) => {
      const { router, screen } = await renderAt(path, () =>
        Promise.reject(new ApiError(403, 'MFA_REQUIRED')),
      )

      await expect.element(screen.getByText('Écran du second facteur')).toBeVisible()
      expect(router.state.location.pathname).toBe('/double-authentification')
    },
  )

  it('AUTH-24 : une session complète ne reste pas sur /double-authentification', async () => {
    const { router, screen } = await renderAt('/double-authentification', () =>
      Promise.resolve(ACTIVE),
    )

    await expect.element(screen.getByText('Accueil')).toBeVisible()
    expect(router.state.location.pathname).toBe('/')
  })

  it('AUTH-24, ADR 0055 : un 403 MFA_REQUIRED en cours de route relit /me et mène au second facteur', async () => {
    mfaRequired = false
    const { router, screen } = await renderAt('/mfa', () =>
      mfaRequired ? Promise.reject(new ApiError(403, 'MFA_REQUIRED')) : Promise.resolve(ACTIVE),
    )

    await expect.element(screen.getByText('Écran du second facteur')).toBeVisible()
    expect(router.state.location.pathname).toBe('/double-authentification')
  })

  it('A10 : /me injoignable affiche « Impossible de charger », et « Réessayer » relit le compte', async () => {
    let calls = 0
    const { screen } = await renderAt('/', () => {
      calls += 1
      return calls === 1 ? Promise.reject(new NetworkError()) : Promise.resolve(ACTIVE)
    })

    await expect
      .element(screen.getByRole('heading', { name: 'Impossible de charger' }))
      .toBeVisible()
    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect.element(screen.getByText('Accueil')).toBeVisible()
    expect(calls).toBe(2)
  })

  it('A10 : une relecture de /me qui échoue garde l’écran et la saisie en cours, le compte étant connu', async () => {
    let calls = 0
    const { screen } = await renderAt('/saisie', () => {
      calls += 1
      return calls === 1 ? Promise.resolve(ACTIVE) : Promise.reject(new NetworkError())
    })
    await screen.getByLabelText('saisie').fill('503271')
    await screen.getByRole('button', { name: 'relire' }).click()

    await expect.poll(() => calls).toBe(2)
    await expect.element(screen.getByLabelText('saisie')).toHaveValue('503271')
    await expect
      .element(screen.getByRole('heading', { name: 'Impossible de charger' }))
      .not.toBeInTheDocument()
  })
})

describe('KEY-11 : la zone du compte actif attend le contrôle de l’Autorité (ADR 0027, point 5)', () => {
  it('KEY-11 : au premier usage, la clé servie est épinglée et l’accueil s’affiche', async () => {
    const store = await freshKeyStore()
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE), { store })

    await expect.element(screen.getByText('Accueil')).toBeVisible()
    await expect(store.loadAuthority()).resolves.toHaveLength(32)
  })

  it('KEY-11 : une Autorité changée bloque l’application, sans aucun écran du compte', async () => {
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE), {
      store: await freshKeyStore(OTHER_AUTHORITY),
    })

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Autorité SEAL modifiée' }))
      .toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
  })

  it('ADR 0027, point 5 : une réponse incohérente bloque aussi, et rien n’est épinglé', async () => {
    const store = await freshKeyStore()
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE), {
      store,
      authority: servingAuthority({ ...VECTOR_AUTHORITY, fingerprint: '0'.repeat(64) }),
    })

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Autorité SEAL modifiée' }))
      .toBeVisible()
    await expect(store.loadAuthority()).resolves.toBeUndefined()
  })

  it('KEY-11 : tant que le contrôle n’a pas répondu, aucun écran du compte ne s’affiche', async () => {
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE), {
      authority: {
        fetchAuthority: () => new Promise(() => undefined),
        fetchRevocationList: () => new Promise(() => undefined),
        fetchTreeHead: () => new Promise(() => undefined),
        fetchInclusion: () => new Promise(() => undefined),
        fetchConsistency: () => new Promise(() => undefined),
      },
    })

    await new Promise((resolve) => setTimeout(resolve, 50))
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('A10 : /pki/ca injoignable affiche « Impossible de charger », et « Réessayer » relance le contrôle', async () => {
    let calls = 0
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE), {
      authority: {
        fetchRevocationList: () => new Promise(() => undefined),
        fetchTreeHead: () => new Promise(() => undefined),
        fetchInclusion: () => new Promise(() => undefined),
        fetchConsistency: () => new Promise(() => undefined),
        fetchAuthority: () => {
          calls += 1
          return calls === 1
            ? Promise.reject(new NetworkError())
            : Promise.resolve(VECTOR_AUTHORITY)
        },
      },
    })

    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect.element(screen.getByText('Accueil')).toBeVisible()
    expect(calls).toBe(2)
  })

  it('ADR 0025, point 9 : un anonyme et un compte en attente n’interrogent pas /pki/ca', async () => {
    let calls = 0
    const authority: IAuthorityApi = {
      fetchRevocationList: () => new Promise(() => undefined),
      fetchTreeHead: () => new Promise(() => undefined),
      fetchInclusion: () => new Promise(() => undefined),
      fetchConsistency: () => new Promise(() => undefined),
      fetchAuthority: () => {
        calls += 1
        return Promise.resolve(VECTOR_AUTHORITY)
      },
    }
    const anonymous = await renderAt('/connexion', () => Promise.resolve(null), { authority })
    await expect.element(anonymous.screen.getByText('Écran de connexion')).toBeVisible()
    const pending = await renderAt('/verification-courriel', () => Promise.resolve(PENDING), {
      authority,
    })
    await expect.element(pending.screen.getByText('Écran de vérification')).toBeVisible()

    expect(calls).toBe(0)
  })

  describe('ADR 0027, point 7 : un contrôle frais à chaque entrée dans la zone', () => {
    /** Entre dans la zone, en sort par /libre, puis y revient ; le second contrôle répond selon `second`. */
    async function reenter(second: () => Promise<AuthorityView>) {
      let calls = 0
      const authority: IAuthorityApi = {
        fetchRevocationList: () => new Promise(() => undefined),
        fetchTreeHead: () => new Promise(() => undefined),
        fetchInclusion: () => new Promise(() => undefined),
        fetchConsistency: () => new Promise(() => undefined),
        fetchAuthority: () => {
          calls += 1
          return calls === 1 ? Promise.resolve(VECTOR_AUTHORITY) : second()
        },
      }
      const { router, screen } = await renderAt('/', () => Promise.resolve(ACTIVE), { authority })
      await expect.element(screen.getByText('Accueil')).toBeVisible()
      await router.navigate('/libre')
      await expect.element(screen.getByText('Libre')).toBeVisible()
      await router.navigate('/')
      return { screen, calls: () => calls }
    }

    it('ADR 0027 : au retour, rien ne s’affiche avant la réponse du nouveau contrôle', async () => {
      const { screen, calls } = await reenter(() => new Promise(() => undefined))

      await vi.waitFor(() => {
        expect(calls()).toBe(2)
      })
      await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    })

    it('ADR 0027 : au retour, un contrôle en échec mène à « Impossible de charger »', async () => {
      const { screen } = await reenter(() => Promise.reject(new NetworkError()))

      await expect
        .element(screen.getByRole('heading', { name: 'Impossible de charger' }))
        .toBeVisible()
      await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    })

    it('KEY-11 : au retour, une Autorité changée bloque l’application', async () => {
      const { screen } = await reenter(() =>
        Promise.resolve({ ...VECTOR_AUTHORITY, fingerprint: '0'.repeat(64) }),
      )

      await expect
        .element(screen.getByRole('heading', { level: 1, name: 'Autorité SEAL modifiée' }))
        .toBeVisible()
    })
  })
})

describe('KEY-02, KEY-33 : la zone du compte actif attend un trousseau complet (ADR 0029)', () => {
  afterEach(() => {
    keys.status = () => Promise.resolve('ready')
    keys.waiting = false
    keys.owners.length = 0
    focusManager.setFocused(undefined)
  })

  it('KEY-02 : sans trousseau ni coffre, le dialogue de la clé s’affiche seul, puis l’accueil une fois le parcours fini', async () => {
    let status: KeyStatus = 'setup'
    keys.status = () => Promise.resolve(status)
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect.element(screen.getByRole('button', { name: 'Dialogue de la clé' })).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    expect(keys.owners[0]).toEqual({ userId: ACTIVE.id, username: ACTIVE.username })
    status = 'ready'
    await screen.getByRole('button', { name: 'Dialogue de la clé' }).click()
    await expect.element(screen.getByText('Accueil')).toBeVisible()
  })

  it('KEY-33 : un coffre sans trousseau sur l’appareil mène à la restauration, puis à l’accueil', async () => {
    let status: KeyStatus = 'restore'
    keys.status = () => Promise.resolve(status)
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect.element(screen.getByRole('button', { name: 'Restauration' })).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    status = 'ready'
    await screen.getByRole('button', { name: 'Restauration' }).click()
    await expect.element(screen.getByText('Accueil')).toBeVisible()
  })

  it('KEY-35, ADR 0054 (décision 11) : une VDK périmée mène à la restauration par la nouvelle clé, puis à l’accueil', async () => {
    let status: KeyStatus = 'stale'
    keys.status = () => Promise.resolve(status)
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect
      .element(screen.getByRole('button', { name: 'Restauration, clé changée' }))
      .toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    status = 'ready'
    await screen.getByRole('button', { name: 'Restauration, clé changée' }).click()
    await expect.element(screen.getByText('Accueil')).toBeVisible()
  })

  it('16.1, ADR 0061 (décision 6) : un certificat d’une autre clé d’identité bloque ; effacer les clés ou se déconnecter', async () => {
    keys.status = () => Promise.resolve('foreign')
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Identité SEAL modifiée' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Le serveur présente pour votre compte une autre clé d’identité que celle de cet appareil. Si vous avez réinitialisé votre identité depuis un autre appareil, effacez les clés de cet appareil. Sinon, par sécurité, prévenez l’administrateur du serveur.',
        ),
      )
      .toBeVisible()
    // ADR 0061 (décision 6) : effacer les clés de l'appareil (KEY-42), puis se déconnecter ; rien d'autre.
    expect(screen.getByRole('button').elements()).toHaveLength(2)
    await expect
      .element(
        screen.getByRole('button', { name: 'Se déconnecter et effacer les clés de cet appareil' }),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Se déconnecter', exact: true }))
      .toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
  })

  it('A10, ADR 0029 (point 10) : un état des clés en échec affiche « Impossible de charger » et « Se déconnecter », et « Réessayer » le relit', async () => {
    keys.status = () => Promise.reject(new NetworkError())
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect.element(screen.getByRole('alert')).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    keys.status = () => Promise.resolve('ready')
    await screen.getByRole('button', { name: 'Réessayer' }).click()
    await expect.element(screen.getByText('Accueil')).toBeVisible()
  })

  it('A10, ADR 0029 (point 10) : une relecture ratée au retour du focus garde la restauration et la clé en cours de saisie', async () => {
    keys.status = () => Promise.resolve('restore')
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))
    await screen.getByLabelText('clé saisie').fill('8WQK 3MZD')

    keys.status = () => Promise.reject(new NetworkError())
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await new Promise((resolve) => setTimeout(resolve, 50))

    await expect.element(screen.getByLabelText('clé saisie')).toHaveValue('8WQK 3MZD')
    expect(screen.getByRole('button', { name: 'Réessayer' }).query()).toBeNull()
  })

  it('ADR 0029, point 10 : une relecture ratée à la fin du dialogue mène à « Impossible de charger », pas à une page blanche', async () => {
    keys.status = () => Promise.resolve('setup')
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))
    await expect.element(screen.getByRole('button', { name: 'Dialogue de la clé' })).toBeVisible()

    keys.status = () => Promise.reject(new NetworkError())
    await screen.getByRole('button', { name: 'Dialogue de la clé' }).click()

    await expect.element(screen.getByRole('button', { name: 'Réessayer' })).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
  })

  it('ADR 0029, point 13 : un onglet qui attend le verrou tenu par un autre le dit, avec « Se déconnecter », sans écran du compte', async () => {
    keys.status = () => new Promise(() => undefined)
    keys.waiting = true
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect
      .element(screen.getByText('Vos clés sont en cours de création dans un autre onglet.'))
      .toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
  })

  it('KEY-02 : tant que l’état des clés n’est pas connu, rien du compte ne s’affiche', async () => {
    keys.status = () => new Promise(() => undefined)
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await new Promise((resolve) => setTimeout(resolve, 50))
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('KEY-11 : l’état des clés ne se lit qu’après le contrôle de l’Autorité', async () => {
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE), {
      store: await freshKeyStore(OTHER_AUTHORITY),
    })

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Autorité SEAL modifiée' }))
      .toBeVisible()
    expect(keys.owners).toEqual([])
  })
})

describe('KEY-15, ADR 0059 (décision 7) : certificat hors du journal de transparence', () => {
  afterEach(() => {
    transparency.verdict = () => Promise.resolve('logged')
    transparency.owners.length = 0
  })

  it('KEY-15 : un certificat hors du journal bloque, avec « Se déconnecter » pour seule issue', async () => {
    transparency.verdict = () => Promise.resolve('unlogged')
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect
      .element(
        screen.getByRole('heading', {
          level: 1,
          name: 'Certificat hors du journal de transparence',
        }),
      )
      .toBeVisible()
    expect(screen.getByRole('button').elements()).toHaveLength(1)
    await expect.element(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    expect(transparency.owners).toContain(ACTIVE.id)
  })

  it('KEY-15 : le blocage tient pour la page, même si une relecture au retour du focus le dément', async () => {
    transparency.verdict = () => Promise.resolve('unlogged')
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))
    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Certificat hors du journal de transparence',
    })
    await expect.element(heading).toBeVisible()

    transparency.verdict = () => Promise.resolve('logged')
    focusManager.setFocused(false)
    focusManager.setFocused(true)

    await new Promise((resolve) => setTimeout(resolve, 50))
    await expect.element(heading).toBeVisible()
    await expect.element(screen.getByText('Accueil')).not.toBeInTheDocument()
    focusManager.setFocused(undefined)
  })

  it('KEY-15 : un certificat inclus laisse l’accueil', async () => {
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect.element(screen.getByText('Accueil')).toBeVisible()
  })

  it.each([
    ['injoignable', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['sans réponse', () => new Promise<never>(() => undefined)],
  ])('KEY-15, A10 : un journal %s ne bloque pas : l’accueil s’affiche', async (_name, verdict) => {
    transparency.verdict = verdict
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect.element(screen.getByText('Accueil')).toBeVisible()
  })

  it('KEY-15 : le journal ne se lit qu’avec un trousseau complet', async () => {
    keys.status = () => Promise.resolve('setup')
    const { screen } = await renderAt('/', () => Promise.resolve(ACTIVE))

    await expect.element(screen.getByRole('button', { name: 'Dialogue de la clé' })).toBeVisible()
    expect(transparency.owners).toEqual([])
    keys.status = () => Promise.resolve('ready')
  })
})
