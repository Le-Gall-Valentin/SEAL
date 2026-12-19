import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import {
  DEFAULT_PREFERENCES,
  DEFAULT_PRIVACY,
  PreferencesApiProvider,
  PrivacyApiProvider,
} from '@/entities/preferences'
import { BlocksApiProvider } from '@/features/block-user'
import { LockProvider, useLock } from '@/features/lock-screen'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Locator, page } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { type LoginMethods, LoginMethodsApiProvider } from '@/entities/account'
import { AccountSessionsApiProvider } from '@/entities/account-session'
import { SecurityEventsApiProvider } from '@/entities/security-event'
import { type OAuthProviderId, OAuthProvidersApiProvider } from '@/entities/oauth-provider'
import { PasswordBlocklistProvider } from '@/entities/password'
import { KeysApiProvider, KeyStoreProvider } from '@/entities/keyring'
import { GroupOpSignerProvider } from '@/entities/message'
import { type Account, SessionApiProvider } from '@/entities/session'
import { ProfileApiProvider } from '@/features/change-display-name'
import { DeleteAccountApiProvider } from '@/features/delete-account'
import { EmailChangeApiProvider } from '@/features/change-email'
import { PasswordChangeApiProvider } from '@/features/change-password'
import { type ILinkIdentityApi, LinkIdentityApiProvider } from '@/features/link-identity'
import { LogoutApiProvider } from '@/features/logout'
import { ReauthApiProvider } from '@/features/reauthenticate'
import { ApiError } from '@/shared/lib'
import { SettingsPage } from './SettingsPage'

// Dialogue-Cle-Recuperation est éprouvé dans features/key-setup ; ici, la page l'ouvre en variante « regenerate » et
// réagit à sa fin et à sa demande de ré-authentification (KEY-35, ADR 0054 décision 2).
const dialog = vi.hoisted(() => ({ onDone: () => undefined, retries: 0 }))
vi.mock('@/features/key-setup', () => ({
  KeySetupDialog: (props: {
    readonly variant?: string
    readonly owner: { readonly userId: string; readonly username: string }
    readonly onDone: () => void
    readonly onReauthRequired?: (retry: () => void) => void
  }) => (
    <div role="dialog" aria-label={`Clé de récupération (${props.variant ?? 'setup'})`}>
      <span>{props.owner.username}</span>
      <button type="button" onClick={props.onDone}>
        Fin du dialogue
      </button>
      <button
        type="button"
        onClick={() => {
          props.onReauthRequired?.(() => {
            dialog.retries += 1
          })
        }}
      >
        Mode sudo requis
      </button>
    </div>
  ),
}))

const ACCOUNT: Account = {
  id: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin.dupont',
  displayName: 'Valentin Dupont',
  email: 'valentin.dupont@uqac.ca',
  status: 'ACTIVE',
  verification: null,
  totpEnabled: false,
  recoveryCodesLeft: 0,
}
const never = () => Promise.reject(new Error('non attendu'))

type KeyStore = Parameters<typeof KeyStoreProvider>[0]['api']
type KeysApi = Parameters<typeof KeysApiProvider>[0]['api']
type Certificate = NonNullable<Awaited<ReturnType<KeyStore['loadCertificate']>>>

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
// Vecteurs de PROTOCOL.md 4.1 et 4.6 (vectors/identity.json, vectors/fingerprint.json).
const MY_IK = fromBase64Url('PUAXw-hDiVqStwqnTRt-vJyYLM8uxJaMwM1V8Sr0Zgw')
const MY_FPR = '94DFD5FEA26895E744FAE00344AE405BF7AB0BCFBAED1196E6E25C4F655B43DE'
const CA_KEY = fromBase64Url('11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo')
const CA_FPR = '21FE31DFA154A261626BF854046FD2271B7BED4B6ABE45AA58877EF47F9721B9'
/** Les 16 blocs, séparés par des espaces, tels qu'on les lit et qu'on les copie. */
const blocks = (fingerprint: string) => fingerprint.match(/.{4}/g)?.join(' ') ?? ''
/** Les blocs rendus, cellule par cellule (la grille les concatène sans espace dans textContent). */
const cellsOf = (group: Locator) =>
  Array.from(group.element().children, (cell) => cell.textContent).join(' ')
/** Midi UTC : la date reste la même dans tous les fuseaux. */
const IDENTITY_AT = Date.UTC(2026, 8, 2, 12)
const RECOVERY_AT = Date.UTC(2026, 10, 14, 12)
const REGENERATED_AT = Date.UTC(2026, 11, 7, 12)

const CERTIFICATE: Certificate = {
  serial: new Uint8Array(16).fill(1),
  issuerKeyId: new Uint8Array(8).fill(2),
  subjectId: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin.dupont',
  ikPublic: MY_IK,
  notBefore: IDENTITY_AT,
  notAfter: IDENTITY_AT + 397 * 86_400_000,
  usage: 3,
  signature: new Uint8Array(64).fill(3),
}

/** Trousseau de l'appareil : certificat et Autorité épinglée pour « Mes clés » ; aucun test n'efface les clés. */
const store: KeyStore = {
  loadKeyring: never,
  saveKeyring: never,
  loadCertificate: () => Promise.resolve(CERTIFICATE),
  loadAuthority: () => Promise.resolve(CA_KEY),
  loadContact: never,
  updateContact: never,
  loadGroupHead: never,
  advanceGroupHead: never,
  close: () => undefined,
}

const vaultAt = (recoveryKeyCreatedAt: number) => ({
  vaultVersion: 2,
  salt: 'A'.repeat(22),
  nonceK: 'A'.repeat(16),
  wrappedVdk: 'A'.repeat(64),
  nonceB: 'A'.repeat(16),
  blob: 'A'.repeat(64),
  recoveryKeyCreatedAt,
})

interface Fakes {
  readonly readVault?: KeysApi['readVault']
  readonly methods?: LoginMethods | (() => Promise<LoginMethods>)
  readonly requestEmail?: (email: string) => Promise<void>
  readonly reauthenticate?: (password: string) => Promise<void>
  readonly linkIdentity?: Partial<ILinkIdentityApi>
  readonly providers?: readonly OAuthProviderId[]
  readonly changePassword?: (change: {
    readonly currentPassword: string | null
    readonly newPassword: string
    readonly signOutOtherSessions: boolean
  }) => Promise<void>
}

function Providers({ fakes, children }: { readonly fakes: Fakes; readonly children: ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SessionApiProvider
        api={{ me: () => Promise.resolve(ACCOUNT), reloadCsrf: () => Promise.resolve() }}
      >
        <PasswordBlocklistProvider api={{ load: () => Promise.resolve([]) }}>
          <LoginMethodsApiProvider
            api={{
              loginMethods: () =>
                typeof fakes.methods === 'function'
                  ? fakes.methods()
                  : Promise.resolve(
                      fakes.methods ?? { passwordSet: true, providers: [], identities: [] },
                    ),
            }}
          >
            <OAuthProvidersApiProvider
              api={{ providers: () => Promise.resolve(fakes.providers ?? ['google', 'github']) }}
            >
              <ReauthApiProvider
                api={{
                  reauthenticate: fakes.reauthenticate ?? never,
                  reauthenticateWithCode: never,
                }}
              >
                <ProfileApiProvider api={{ changeDisplayName: never }}>
                  <PasswordChangeApiProvider
                    api={{ changePassword: fakes.changePassword ?? never }}
                  >
                    <LinkIdentityApiProvider
                      api={{
                        startLink: never,
                        navigate: () => undefined,
                        unlink: never,
                        ...fakes.linkIdentity,
                      }}
                    >
                      <EmailChangeApiProvider
                        api={{ request: fakes.requestEmail ?? never, confirm: never }}
                      >
                        <LogoutApiProvider api={{ logout: () => Promise.resolve() }}>
                          <KeysApiProvider
                            api={{
                              createChallenge: never,
                              publishIdentity: never,
                              resetIdentity: never,
                              publishSubkey: never,
                              readVault:
                                fakes.readVault ?? (() => Promise.resolve(vaultAt(RECOVERY_AT))),
                              saveVault: never,
                              regenerateRecoveryKey: never,
                              readOwnKeys: never,
                            }}
                          >
                            <KeyStoreProvider api={store}>
                              <AccountSessionsApiProvider
                                api={{
                                  sessions: () => Promise.resolve([]),
                                  revoke: never,
                                  revokeOthers: never,
                                }}
                              >
                                <GroupOpSignerProvider api={{ act: never, create: never }}>
                                  <DeleteAccountApiProvider
                                    api={{
                                      reauthenticate: never,
                                      conversations: never,
                                      leave: never,
                                      deleteAccount: never,
                                      leaveApp: () => undefined,
                                    }}
                                  >
                                    <PreferencesApiProvider
                                      api={{
                                        preferences: () => Promise.resolve(DEFAULT_PREFERENCES),
                                        save: (next) => Promise.resolve(next),
                                      }}
                                    >
                                      <PrivacyApiProvider
                                        api={{
                                          privacy: () => Promise.resolve(DEFAULT_PRIVACY),
                                          save: (next) => Promise.resolve(next),
                                        }}
                                      >
                                        <BlocksApiProvider
                                          api={{
                                            block: never,
                                            unblock: never,
                                            blocked: () => Promise.resolve([]),
                                          }}
                                        >
                                          <SecurityEventsApiProvider
                                            api={{
                                              page: () =>
                                                Promise.resolve({ items: [], next: null }),
                                            }}
                                          >
                                            <LockProvider>
                                              {children}
                                              <LockState />
                                            </LockProvider>
                                          </SecurityEventsApiProvider>
                                        </BlocksApiProvider>
                                      </PrivacyApiProvider>
                                    </PreferencesApiProvider>
                                  </DeleteAccountApiProvider>
                                </GroupOpSignerProvider>
                              </AccountSessionsApiProvider>
                            </KeyStoreProvider>
                          </KeysApiProvider>
                        </LogoutApiProvider>
                      </EmailChangeApiProvider>
                    </LinkIdentityApiProvider>
                  </PasswordChangeApiProvider>
                </ProfileApiProvider>
              </ReauthApiProvider>
            </OAuthProvidersApiProvider>
          </LoginMethodsApiProvider>
        </PasswordBlocklistProvider>
      </SessionApiProvider>
    </QueryClientProvider>
  )
}

/** Témoin du verrou de la coque, que la page fournit à « Verrouiller maintenant » (ACC-05, ADR 0056). */
function LockState() {
  return <output aria-label="Verrou">{useLock().locked ? 'verrouillé' : 'ouvert'}</output>
}

async function renderAt(entry: string, width: number, height: number, fakes: Fakes = {}) {
  await page.viewport(width, height)
  // ADR 0062 (décision 2) : le cadre à hauteur d'écran de la coque.
  const router = createMemoryRouter(
    [
      {
        path: '/parametres',
        element: (
          <div data-testid="cadre" className="flex h-dvh flex-col overflow-hidden">
            <SettingsPage />
          </div>
        ),
      },
    ],
    { initialEntries: [entry] },
  )
  const screen = await render(
    <Providers fakes={fakes}>
      <RouterProvider router={router} />
    </Providers>,
  )
  return { router, screen }
}

describe('ACC-01 à ACC-03, ADR 0035 : écran Paramètres', () => {
  afterEach(async () => {
    await page.viewport(1280, 800)
  })

  it('ACC-03, ADR 0054 (décision 5), ACC-05, ACC-07, Parametres-Ordinateur : navigation des sections (Compte, Sécurité, Préférences, Zone dangereuse), puis Profil, Courriel et Mot de passe', async () => {
    const { screen } = await renderAt('/parametres', 1440, 1100)

    const sections = screen.getByRole('navigation', { name: 'Sections des paramètres' })
    await expect
      .element(sections.getByRole('heading', { level: 1, name: 'Paramètres' }))
      .toBeVisible()
    await expect
      .element(sections.getByRole('link', { name: 'Compte' }))
      .toHaveAttribute('aria-current', 'page')
    expect(sections.getByRole('link').elements()).toHaveLength(5)
    await expect
      .element(sections.getByRole('link', { name: 'Zone dangereuse' }))
      .toHaveAttribute('href', '/parametres?section=zone-dangereuse')
    await expect
      .element(sections.getByRole('link', { name: 'Sécurité' }))
      .not.toHaveAttribute('aria-current')
    await expect.element(sections.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Compte' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 3, name: 'Profil' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 3, name: 'Courriel' })).toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Mot de passe' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Comptes liés' }))
      .toBeVisible()
  })

  it('ACC-08, ADR 0058 (décision 1) : dans Sécurité, la carte « Journal de sécurité » suit « Sessions »', async () => {
    const { screen } = await renderAt('/parametres?section=securite', 1440, 1100)

    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Journal de sécurité' }))
      .toBeVisible()
    const titles = screen
      .getByRole('heading', { level: 3 })
      .elements()
      .map((heading) => heading.textContent)
    const sessions = titles.findIndex((title) => title.startsWith('Sessions'))
    expect(sessions).toBeGreaterThanOrEqual(0)
    expect(titles[sessions + 1]).toBe('Journal de sécurité')
  })

  it('KEY-42, ADR 0054 (décision 1) : sous « Se déconnecter », « Se déconnecter et effacer les clés de cet appareil », sur ordinateur et téléphone', async () => {
    for (const [width, height] of [
      [1440, 1100],
      [390, 844],
    ] as const) {
      const { screen } = await renderAt('/parametres', width, height)
      const logout = screen.getByRole('button', { name: 'Se déconnecter', exact: true })
      const erase = screen.getByRole('button', {
        name: 'Se déconnecter et effacer les clés de cet appareil',
      })

      await expect.element(logout).toBeVisible()
      await expect.element(erase).toBeVisible()
      expect(
        logout.element().compareDocumentPosition(erase.element()) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      await screen.unmount()
    }
  })

  it('ACC-04, ADR 0055 : un compte sans mot de passe voit « Définir un mot de passe »', async () => {
    const { screen } = await renderAt('/parametres', 1440, 1100, {
      methods: { passwordSet: false, providers: ['google'], identities: [] },
    })

    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Mot de passe' }))
      .toBeVisible()
    await expect
      .element(screen.getByText('Ajoutez un mot de passe pour vous connecter sans fournisseur.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Définir un mot de passe' }))
      .toBeVisible()
  })

  it('ACC-04, ADR 0055 : la définition réussie relit les méthodes ; la carte passe au changement', async () => {
    let passwordSet = false
    const strong = 'raquette-sous-la-neige'
    const { screen } = await renderAt('/parametres', 1440, 1100, {
      methods: () => Promise.resolve({ passwordSet, providers: ['google'], identities: [] }),
      changePassword: () => {
        passwordSet = true
        return Promise.resolve()
      },
    })

    await screen.getByRole('button', { name: 'Définir un mot de passe' }).click()
    const dialog = screen.getByRole('dialog', { name: 'Définir un mot de passe' })
    await dialog.getByLabelText('Nouveau mot de passe').fill(strong)
    await dialog.getByLabelText('Confirmer le mot de passe').fill(strong)
    await dialog.getByRole('button', { name: 'Définir un mot de passe' }).click()

    await expect
      .element(screen.getByRole('button', { name: 'Changer le mot de passe' }))
      .toBeVisible()
  })

  describe('ACC-04 : « Comptes liés »', () => {
    const LINKED_AT = new Date('2026-12-01T09:30:00Z')
    const linkedToGoogle: LoginMethods = {
      passwordSet: true,
      providers: ['google'],
      identities: [{ provider: 'google', email: 'valentin@gmail.com', linkedAt: LINKED_AT }],
    }
    const card = (screen: Awaited<ReturnType<typeof renderAt>>['screen']) =>
      screen.getByRole('region', { name: 'Comptes liés' })

    it('ACC-04 : « Lié · courriel » pour un fournisseur lié, « Non lié » pour un fournisseur configuré', async () => {
      const { screen } = await renderAt('/parametres', 1440, 1100, { methods: linkedToGoogle })

      const linked = card(screen)
      await expect
        .element(
          linked.getByText(
            'Connectez-vous avec un fournisseur d’identité en plus de votre mot de passe.',
          ),
        )
        .toBeVisible()
      const rows = linked.getByRole('listitem')
      await expect
        .element(rows.nth(0))
        .toMatchTextContent(/^Google\s*Lié · valentin@gmail\.com\s*Délier$/)
      await expect.element(rows.nth(1)).toMatchTextContent(/^GitHub\s*Non lié\s*Lier$/)
      expect(rows.elements()).toHaveLength(2)
    })

    it('ACC-04 : sans fournisseur configuré ni lié, la carte ne s’affiche pas', async () => {
      const { screen } = await renderAt('/parametres', 1440, 1100, { providers: [] })

      await expect
        .element(screen.getByRole('button', { name: 'Changer le mot de passe' }))
        .toBeVisible()
      expect(screen.getByRole('region', { name: 'Comptes liés' }).elements()).toHaveLength(0)
    })

    it('ACC-04 : un fournisseur lié reste affiché, pour être délié, même s’il n’est plus configuré', async () => {
      const { screen } = await renderAt('/parametres', 1440, 1100, {
        methods: {
          passwordSet: true,
          providers: ['microsoft'],
          identities: [{ provider: 'microsoft', email: null, linkedAt: LINKED_AT }],
        },
      })

      const first = card(screen).getByRole('listitem').nth(0)
      await expect.element(first).toMatchTextContent(/^Microsoft\s*\(compte UQAC\)\s*Lié\s*Délier$/)
    })

    it('ACC-04 : « Délier » refusé pour la dernière méthode de connexion affiche LAST_LOGIN_METHOD traduit', async () => {
      const unlink = vi.fn(() => Promise.reject(new ApiError(409, 'LAST_LOGIN_METHOD')))
      const { screen } = await renderAt('/parametres', 1440, 1100, {
        methods: { ...linkedToGoogle, passwordSet: false },
        linkIdentity: { unlink },
      })

      await card(screen).getByRole('button', { name: 'Délier' }).click()

      await expect
        .element(
          card(screen).getByText(
            'Définissez d’abord un mot de passe : ce fournisseur est votre seule méthode de connexion.',
          ),
        )
        .toBeVisible()
      expect(unlink).toHaveBeenCalledWith('google')
    })

    it('ACC-04 : « Délier » réussi relit les méthodes ; le fournisseur repasse à « Non lié »', async () => {
      let linked = true
      const unlink = vi.fn(() => {
        linked = false
        return Promise.resolve()
      })
      const { screen } = await renderAt('/parametres', 1440, 1100, {
        methods: () =>
          Promise.resolve(
            linked ? linkedToGoogle : { passwordSet: true, providers: [], identities: [] },
          ),
        linkIdentity: { unlink },
      })

      await card(screen).getByRole('button', { name: 'Délier' }).click()

      await expect
        .element(card(screen).getByRole('listitem').nth(0))
        .toMatchTextContent(/^Google\s*Non lié\s*Lier$/)
      expect(unlink).toHaveBeenCalledWith('google')
    })

    it('ACC-04 : « Lier » navigue vers le départ OAuth seulement après le 204', async () => {
      const steps: string[] = []
      const { screen } = await renderAt('/parametres', 1440, 1100, {
        methods: linkedToGoogle,
        linkIdentity: {
          startLink: (provider) => {
            steps.push(`start ${provider}`)
            return Promise.resolve()
          },
          navigate: (path) => {
            steps.push(`navigate ${path}`)
          },
        },
      })

      await card(screen).getByRole('button', { name: 'Lier' }).click()

      await expect
        .poll(() => steps)
        .toEqual(['start github', 'navigate /oauth2/authorization/github'])
    })

    it('ACC-04, ADR 0055 : « Lier » refusé parce que le fournisseur est déjà lié à ce compte (autre onglet) relit les méthodes, sans alerte', async () => {
      let linked = false
      const { screen } = await renderAt('/parametres', 1440, 1100, {
        methods: () =>
          Promise.resolve(
            linked ? linkedToGoogle : { passwordSet: true, providers: [], identities: [] },
          ),
        linkIdentity: {
          startLink: () => {
            linked = true
            return Promise.reject(new ApiError(409, 'OAUTH_ALREADY_LINKED'))
          },
        },
      })

      await card(screen).getByRole('listitem').nth(0).getByRole('button', { name: 'Lier' }).click()

      await expect
        .element(card(screen).getByRole('listitem').nth(0))
        .toMatchTextContent(/^Google\s*Lié · valentin@gmail\.com\s*Délier$/)
      expect(card(screen).getByRole('alert').elements()).toHaveLength(0)
    })

    it('ACC-04, AUTH-55 : sans mode sudo, « Lier » ouvre la ré-authentification, puis repart', async () => {
      let sudo = false
      const steps: string[] = []
      const { screen } = await renderAt('/parametres', 1440, 1100, {
        methods: linkedToGoogle,
        reauthenticate: () => {
          sudo = true
          return Promise.resolve()
        },
        linkIdentity: {
          startLink: (provider) => {
            steps.push(`start ${provider}`)
            return sudo ? Promise.resolve() : Promise.reject(new ApiError(403, 'REAUTH_REQUIRED'))
          },
          navigate: (path) => {
            steps.push(`navigate ${path}`)
          },
        },
      })

      await card(screen).getByRole('button', { name: 'Lier' }).click()
      const reauth = screen.getByRole('dialog', { name: 'Confirmez votre identité' })
      await reauth.getByLabelText('Mot de passe').fill('ma phrase de passe')
      await reauth.getByRole('button', { name: 'Confirmer' }).click()

      await expect
        .poll(() => steps)
        .toEqual(['start github', 'start github', 'navigate /oauth2/authorization/github'])
    })

    it('ACC-04, ADR 0055 : le retour d’une liaison refusée (OAUTH_ALREADY_LINKED) s’annonce', async () => {
      const { screen } = await renderAt('/parametres?erreur=OAUTH_ALREADY_LINKED', 1440, 1100)

      await expect
        .element(screen.getByText('Ce compte est déjà lié à un autre compte SEAL.'))
        .toBeVisible()
    })
  })

  it('AUTH-55, ADR 0035 : sans mode sudo, « Confirmez votre identité » s’ouvre ; le mot de passe accepté relance la demande', async () => {
    let sudo = false
    const requested: string[] = []
    const passwords: string[] = []
    const { screen } = await renderAt('/parametres', 1440, 1100, {
      requestEmail: (email) => {
        requested.push(email)
        return sudo ? Promise.resolve() : Promise.reject(new ApiError(403, 'REAUTH_REQUIRED'))
      },
      reauthenticate: (password) => {
        passwords.push(password)
        sudo = true
        return Promise.resolve()
      },
    })

    await screen.getByRole('button', { name: 'Changer de courriel' }).click()
    await screen.getByLabelText('Nouveau courriel').fill('neuve@exemple.ca')
    await screen.getByRole('button', { name: 'Envoyer le code' }).click()
    const reauth = screen.getByRole('dialog', { name: 'Confirmez votre identité' })
    await reauth.getByLabelText('Mot de passe', { exact: true }).fill('phrase secrète')
    await reauth.getByRole('button', { name: 'Confirmer' }).click()

    await expect.element(screen.getByRole('dialog', { name: 'Saisissez le code' })).toBeVisible()
    expect(
      screen.getByRole('dialog', { name: 'Confirmez votre identité' }).elements(),
    ).toHaveLength(0)
    expect(passwords).toEqual(['phrase secrète'])
    expect(requested).toEqual(['neuve@exemple.ca', 'neuve@exemple.ca'])
  })

  it('AUTH-55 : annuler la ré-authentification laisse le dialogue du courriel ouvert, adresse gardée, sans relance', async () => {
    const requested: string[] = []
    const { screen } = await renderAt('/parametres', 1440, 1100, {
      requestEmail: (email) => {
        requested.push(email)
        return Promise.reject(new ApiError(403, 'REAUTH_REQUIRED'))
      },
    })

    await screen.getByRole('button', { name: 'Changer de courriel' }).click()
    await screen.getByLabelText('Nouveau courriel').fill('neuve@exemple.ca')
    await screen.getByRole('button', { name: 'Envoyer le code' }).click()
    await screen
      .getByRole('dialog', { name: 'Confirmez votre identité' })
      .getByRole('button', { name: 'Annuler' })
      .click()

    await expect.element(screen.getByRole('dialog', { name: 'Changer de courriel' })).toBeVisible()
    await expect.element(screen.getByLabelText('Nouveau courriel')).toHaveValue('neuve@exemple.ca')
    expect(requested).toEqual(['neuve@exemple.ca'])
  })

  it('AUTH-55, ADR 0034 : un retour OAuth refusé s’annonce une fois, puis quitte l’adresse', async () => {
    const { router, screen } = await renderAt('/parametres?erreur=REQUEST_REJECTED', 1440, 1100)

    await expect
      .element(screen.getByText('La confirmation par le fournisseur a échoué. Réessayez.'))
      .toBeVisible()
    await expect.poll(() => router.state.location.search).toBe('')
    await expect
      .element(screen.getByText('La confirmation par le fournisseur a échoué. Réessayez.'))
      .toBeVisible()
  })

  it('SEC-01 : un code de retour inconnu n’affiche rien', async () => {
    const { screen } = await renderAt('/parametres?erreur=<b>piège</b>', 1440, 1100)

    await expect.element(screen.getByRole('heading', { level: 3, name: 'Profil' })).toBeVisible()
    expect(screen.getByRole('alert').elements()).toHaveLength(0)
  })

  it('ACC-03, Parametres-Telephone : carte du profil et liste des sections ; Compte s’ouvre en sous-page, puis « Paramètres » revient', async () => {
    const { router, screen } = await renderAt('/parametres', 390, 844)

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Paramètres' }))
      .toBeVisible()
    await expect.element(screen.getByText('@valentin.dupont')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Profil' }).elements()).toHaveLength(0)
    await screen
      .getByRole('navigation', { name: 'Sections des paramètres' })
      .getByRole('link', { name: /Compte/ })
      .click()

    expect(router.state.location.search).toBe('?section=compte')
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Compte' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Profil' })).toBeVisible()
    expect(screen.getByLabelText('Nom affiché').elements()).toHaveLength(1)
    await screen.getByRole('link', { name: 'Paramètres' }).click()
    await expect.element(screen.getByText('@valentin.dupont')).toBeVisible()
  })

  it('ACC-03, ADR 0035 : passer du téléphone à la tablette garde une seule section montée', async () => {
    const { screen } = await renderAt('/parametres?section=compte', 390, 844)
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Profil' })).toBeVisible()

    await page.viewport(820, 1180)
    await expect
      .element(screen.getByRole('navigation', { name: 'Sections des paramètres' }))
      .toBeVisible()
    expect(screen.getByLabelText('Nom affiché').elements()).toHaveLength(1)
  })

  it('AUTH-55, SEC-10 : un retour OAuth limité (RATE_LIMITED) annonce « Trop de tentatives »', async () => {
    const { router, screen } = await renderAt('/parametres?erreur=RATE_LIMITED', 1440, 1100)

    await expect.element(screen.getByText('Trop de tentatives')).toBeVisible()
    await expect.element(screen.getByText('Réessayez plus tard.')).toBeVisible()
    await expect.poll(() => router.state.location.search).toBe('')
  })

  it('ACC-03, Parametres-Telephone : cadenas « Identifiant définitif » ; le résumé de Compte n’annonce pas les comptes liés', async () => {
    const { screen } = await renderAt('/parametres', 390, 844)

    await expect.element(screen.getByRole('img', { name: 'Identifiant définitif' })).toBeVisible()
    await expect
      .element(screen.getByText('Profil, courriel, mot de passe, comptes liés', { exact: true }))
      .toBeVisible()
  })

  it('ACC-07, Parametres-Telephone : « Zone dangereuse », carte à part, ouvre la sous-page « Supprimer le compte »', async () => {
    const { router, screen } = await renderAt('/parametres', 390, 844)

    const list = screen.getByRole('navigation', { name: 'Sections des paramètres' })
    await expect.element(list.getByText('Suppression du compte', { exact: true })).toBeVisible()
    await list.getByRole('link', { name: /Zone dangereuse/ }).click()

    expect(router.state.location.search).toBe('?section=zone-dangereuse')
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Zone dangereuse' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Supprimer le compte' }))
      .toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Supprimer le compte…' })).toBeVisible()
  })

  it.each([
    ['/parametres', 'Changer le mot de passe'],
    ['/parametres?section=zone-dangereuse', 'Supprimer le compte…'],
  ])(
    'A10 : les méthodes du compte illisibles, %s annonce « Impossible de charger » ; « Réessayer » les relit',
    async (entry, action) => {
      let calls = 0
      const { screen } = await renderAt(entry, 1440, 1100, {
        methods: () => {
          calls += 1
          return calls === 1
            ? Promise.reject(new Error('réseau'))
            : Promise.resolve({ passwordSet: true, providers: [], identities: [] })
        },
      })

      const main = screen.getByRole('main')
      await expect.element(main.getByText('Impossible de charger')).toBeVisible()
      await main.getByRole('button', { name: 'Réessayer' }).click()

      await expect.element(main.getByRole('button', { name: action })).toBeVisible()
      expect(main.getByText('Impossible de charger').elements()).toHaveLength(0)
      expect(calls).toBeGreaterThanOrEqual(2)
    },
  )

  it.each([
    [1440, 900],
    [820, 1000],
  ])(
    'ACC-05, ADR 0062 (décision 2), Parametres-Ordinateur : à %i × %i, seul le contenu défile ; la colonne tient dans l’écran, « Se déconnecter » visible',
    async (width, height) => {
      const { screen } = await renderAt('/parametres?section=preferences', width, height)
      // La dernière carte arrivée, le contenu dépasse l'écran.
      await expect
        .element(screen.getByRole('heading', { level: 3, name: 'Notifications' }))
        .toBeInTheDocument()
      const content = screen.getByRole('main').element().parentElement
      expect(content === null ? undefined : getComputedStyle(content).overflowY).toBe('auto')
      expect(content !== null && content.scrollHeight > content.clientHeight).toBe(true)

      const sections = screen.getByRole('navigation', { name: 'Sections des paramètres' }).element()
      const logout = screen.getByRole('button', { name: 'Se déconnecter', exact: true }).element()
      expect(screen.getByTestId('cadre').element().getBoundingClientRect().height).toBe(height)
      expect(sections.getBoundingClientRect().height).toBeLessThanOrEqual(height)
      expect(logout.getBoundingClientRect().bottom).toBeLessThanOrEqual(height)
    },
  )

  it('ACC-03, ADR 0062 (décision 2), Parametres-Telephone : sur un téléphone bas, la liste des sections défile dans le cadre', async () => {
    const { screen } = await renderAt('/parametres', 390, 520)
    const list = screen.getByRole('main')
    await expect.element(list.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeVisible()

    const box = list.element()
    expect(getComputedStyle(box).overflowY).toBe('auto')
    expect(box.scrollHeight).toBeGreaterThan(box.clientHeight)
    expect(screen.getByTestId('cadre').element().getBoundingClientRect().height).toBe(520)
  })

  it('ACC-05, Parametres-Tablette : « Préférences » entre Sécurité et Zone dangereuse, ses cartes en niveau 3', async () => {
    const { router, screen } = await renderAt('/parametres', 1440, 1100)

    const sections = screen.getByRole('navigation', { name: 'Sections des paramètres' })
    await expect.element(sections.getByRole('link', { name: 'Préférences' })).toBeVisible()
    const names = sections
      .getByRole('link')
      .elements()
      .map((link) => link.textContent)
    expect(names).toEqual([
      'Compte',
      'Sécurité',
      'Confidentialité',
      'Préférences',
      'Zone dangereuse',
    ])
    await sections.getByRole('link', { name: 'Préférences' }).click()

    expect(router.state.location.search).toBe('?section=preferences')
    await expect
      .element(sections.getByRole('link', { name: 'Préférences' }))
      .toHaveAttribute('aria-current', 'page')
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Préférences' }))
      .toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 3, name: 'Apparence' })).toBeVisible()
    await expect.element(screen.getByRole('radio', { name: 'Système' })).toBeChecked()
  })

  it('ACC-06, FRD-12, Parametres-Tablette : « Confidentialité », ses réglages puis « Utilisateurs bloqués »', async () => {
    const { router, screen } = await renderAt('/parametres?section=confidentialite', 1440, 1100)

    expect(router.state.location.search).toBe('?section=confidentialite')
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Confidentialité' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Invitations' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Utilisateurs bloqués' }))
      .toBeVisible()
    await expect.element(screen.getByText('Aucun utilisateur bloqué.')).toBeVisible()
  })

  it('ACC-06, Parametres-Telephone : « Confidentialité » et son résumé, avant Préférences', async () => {
    const { screen } = await renderAt('/parametres', 390, 844)

    const list = screen.getByRole('navigation', { name: 'Sections des paramètres' })
    await expect
      .element(list.getByText('Invitations, accusés de lecture, blocages', { exact: true }))
      .toBeVisible()
    const titles = list
      .getByRole('link')
      .elements()
      .map((link) => link.querySelector('.font-semibold')?.textContent)
    expect(titles).toEqual([
      'Compte',
      'Sécurité',
      'Confidentialité',
      'Préférences',
      'Zone dangereuse',
    ])
  })

  it('ACC-05, Parametres-Telephone : « Préférences » et son résumé ouvrent la sous-page', async () => {
    const { router, screen } = await renderAt('/parametres', 390, 844)

    const list = screen.getByRole('navigation', { name: 'Sections des paramètres' })
    await expect
      .element(list.getByText('Thème, langue, affichage, notifications', { exact: true }))
      .toBeVisible()
    await list.getByRole('link', { name: /Préférences/ }).click()

    expect(router.state.location.search).toBe('?section=preferences')
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Préférences' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Notifications' }))
      .toBeVisible()
  })

  it('ACC-03 : sur la sous-page du téléphone, les cartes sont des titres de niveau 2 sous « Compte »', async () => {
    const { screen } = await renderAt('/parametres?section=compte', 390, 844)

    await expect.element(screen.getByRole('heading', { level: 1, name: 'Compte' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Profil' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Courriel' })).toBeVisible()
  })

  it('ACC-01, ADR 0035 : tourner le téléphone garde le dialogue ouvert et sa saisie, dans les deux sens', async () => {
    const { screen } = await renderAt('/parametres?section=compte', 390, 844)

    await screen.getByRole('button', { name: 'Changer le mot de passe' }).click()
    await screen.getByLabelText('Mot de passe actuel').fill('phrase en cours')
    await page.viewport(844, 390)
    await expect
      .element(screen.getByRole('navigation', { name: 'Sections des paramètres' }))
      .toBeInTheDocument()
    await expect
      .element(screen.getByLabelText('Mot de passe actuel'))
      .toHaveValue('phrase en cours')
    await page.viewport(390, 844)
    await expect.element(screen.getByRole('link', { name: 'Paramètres' })).toBeVisible()
    await expect
      .element(screen.getByLabelText('Mot de passe actuel'))
      .toHaveValue('phrase en cours')
  })

  it('ACC-02, ADR 0035 : passer sous 640 px en regardant Compte ouvre sa sous-page et garde le dialogue', async () => {
    const { router, screen } = await renderAt('/parametres', 820, 1180)

    await screen.getByRole('button', { name: 'Changer de courriel' }).click()
    await screen.getByLabelText('Nouveau courriel').fill('neuve@exemple.ca')
    await page.viewport(390, 844)

    await expect.poll(() => router.state.location.search).toBe('?section=compte')
    await expect.element(screen.getByLabelText('Nouveau courriel')).toHaveValue('neuve@exemple.ca')
  })

  it('ACC-05, ADR 0056 (décision 4), Parametres-Tablette : « Verrouillage automatique », dernière carte de Sécurité, verrouille', async () => {
    const { screen } = await renderAt('/parametres?section=securite', 820, 1180)

    const card = screen.getByRole('region', { name: 'Verrouillage automatique' })
    await expect.element(card).toBeVisible()
    const cards = [...document.querySelectorAll('main section[aria-labelledby]')].map(
      (section) => section.querySelector('h3')?.textContent,
    )
    expect(cards.at(-1)).toBe('Verrouillage automatique')
    await card.getByRole('button', { name: 'Verrouiller maintenant' }).click()

    await expect
      .element(screen.getByRole('status', { name: 'Verrou' }))
      .toHaveTextContent('verrouillé')
  })

  it('KEY-10, KEY-35, KEY-52, ADR 0054 (décisions 4 et 5), Parametres-Tablette : la section Sécurité et la carte « Mes clés »', async () => {
    const { router, screen } = await renderAt('/parametres', 820, 1180)
    const sections = screen.getByRole('navigation', { name: 'Sections des paramètres' })

    await sections.getByRole('link', { name: 'Sécurité' }).click()

    expect(router.state.location.search).toBe('?section=securite')
    await expect
      .element(sections.getByRole('link', { name: 'Sécurité' }))
      .toHaveAttribute('aria-current', 'page')
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Sécurité' })).toBeVisible()
    const card = screen.getByRole('region', { name: 'Mes clés' })
    await expect.element(card.getByRole('heading', { level: 3, name: 'Mes clés' })).toBeVisible()
    await expect
      .element(
        card.getByText(
          'Votre clé d’identité publique. Un contact la compare, écran contre écran, avec l’empreinte qu’il voit pour vous.',
        ),
      )
      .toBeVisible()
    const image = card.getByRole('img', { name: /^Motif de la clé 94DF…43DE$/ })
    await expect.element(image).toBeVisible()
    expect(image.element().getBoundingClientRect().width).toBe(96)
    await expect.element(card.getByText('Clé d’identité · créée le 2 septembre 2026')).toBeVisible()
    const my_fprGroup = card.getByRole('group', {
      name: 'Empreinte de la clé, en blocs de quatre caractères',
    })
    await expect.element(my_fprGroup).toBeVisible()
    expect(cellsOf(my_fprGroup)).toBe(blocks(MY_FPR))
    await expect.element(card.getByText('@valentin.dupont')).toBeVisible()
    await expect.element(card.getByText('Clé de récupération', { exact: true })).toBeVisible()
    await expect
      .element(
        card.getByText('Restaure vos clés sur un nouvel appareil · créée le 14 novembre 2026'),
      )
      .toBeVisible()
    await expect.element(card.getByRole('button', { name: 'Régénérer…' })).toBeVisible()
    await expect.element(card.getByText('Autorité SEAL')).toBeVisible()
    await expect
      .element(card.getByText('Empreinte de la clé qui certifie les comptes de ce serveur'))
      .toBeVisible()
    const ca_fprGroup = card.getByRole('group', {
      name: 'Empreinte de l’Autorité, en blocs de quatre caractères',
    })
    await expect.element(ca_fprGroup).toBeVisible()
    expect(cellsOf(ca_fprGroup)).toBe(blocks(CA_FPR))
    // ADR 0054 (décision 4) : l'Autorité n'a que ses blocs, sans motif.
    expect(card.getByRole('img', { name: /^Motif de la clé / }).elements()).toHaveLength(1)
  })

  it('KEY-52 : « Copier l’empreinte » de « Mes clés » copie les 16 blocs de votre clé', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const { screen } = await renderAt('/parametres?section=securite', 1440, 1100)
    const card = screen.getByRole('region', { name: 'Mes clés' })
    await expect.element(card.getByRole('img', { name: /^Motif de la clé / })).toBeVisible()

    await card.getByRole('button', { name: 'Copier l’empreinte' }).click()

    expect(writeText).toHaveBeenCalledExactlyOnceWith(blocks(MY_FPR))
    writeText.mockRestore()
  })

  it('KEY-35, ADR 0054 (décision 2) : « Régénérer… » ouvre Dialogue-Cle-Recuperation en variante regenerate, puis relit la date', async () => {
    let served = RECOVERY_AT
    const { screen } = await renderAt('/parametres?section=securite', 1440, 1100, {
      readVault: () => Promise.resolve(vaultAt(served)),
    })
    const card = screen.getByRole('region', { name: 'Mes clés' })
    await expect.element(card.getByText(/créée le 14 novembre 2026/)).toBeVisible()

    await card.getByRole('button', { name: 'Régénérer…' }).click()
    const opened = screen.getByRole('dialog', { name: 'Clé de récupération (regenerate)' })
    await expect.element(opened.getByText('valentin.dupont', { exact: true })).toBeVisible()
    served = REGENERATED_AT
    await opened.getByRole('button', { name: 'Fin du dialogue' }).click()

    await expect.element(opened).not.toBeInTheDocument()
    await expect.element(card.getByText(/créée le 7 décembre 2026/)).toBeVisible()
  })

  it('KEY-35, AUTH-55 : sans mode sudo, « Confirmez votre identité » s’ouvre ; le mot de passe accepté relance la régénération', async () => {
    dialog.retries = 0
    const { screen } = await renderAt('/parametres?section=securite', 1440, 1100, {
      reauthenticate: () => Promise.resolve(),
    })
    await screen.getByRole('button', { name: 'Régénérer…' }).click()

    await screen.getByRole('button', { name: 'Mode sudo requis' }).click()
    const reauth = screen.getByRole('dialog', { name: 'Confirmez votre identité' })
    await expect.element(reauth).toBeVisible()
    await reauth.getByLabelText('Mot de passe', { exact: true }).fill('phrase secrète')
    await reauth.getByRole('button', { name: 'Confirmer' }).click()

    await expect.poll(() => dialog.retries).toBe(1)
  })

  it('KEY-35, ADR 0054 (décision 18) : annuler « Confirmez votre identité » ferme aussi Dialogue-Cle-Recuperation', async () => {
    const { screen } = await renderAt('/parametres?section=securite', 1440, 1100)
    await screen.getByRole('button', { name: 'Régénérer…' }).click()
    const opened = screen.getByRole('dialog', { name: 'Clé de récupération (regenerate)' })
    await opened.getByRole('button', { name: 'Mode sudo requis' }).click()
    const reauth = screen.getByRole('dialog', { name: 'Confirmez votre identité' })
    await expect.element(reauth).toBeVisible()

    await reauth.getByRole('button', { name: 'Annuler' }).click()

    await expect.element(reauth).not.toBeInTheDocument()
    await expect.element(opened).not.toBeInTheDocument()
  })

  it('KEY-35, échec fermé : sans date de clé de récupération lue, la ligne ne l’invente pas', async () => {
    const { screen } = await renderAt('/parametres?section=securite', 1440, 1100, {
      readVault: () => Promise.reject(new Error('réseau')),
    })
    const card = screen.getByRole('region', { name: 'Mes clés' })

    await expect
      .element(card.getByText('Restaure vos clés sur un nouvel appareil', { exact: true }))
      .toBeVisible()
  })

  it('ACC-03, ADR 0054 (décision 5), Parametres-Telephone : motif de 40 px dans la carte du profil, Sécurité dans la liste, puis sa sous-page', async () => {
    const { router, screen } = await renderAt('/parametres', 390, 844)

    const profile = screen.getByRole('img', { name: /^Motif de la clé 94DF…43DE$/ })
    await expect.element(profile).toBeVisible()
    expect(profile.element().getBoundingClientRect().width).toBe(40)
    const list = screen.getByRole('navigation', { name: 'Sections des paramètres' })
    await expect
      .element(list.getByText('Sessions, double authentification, clés', { exact: true }))
      .toBeVisible()
    await list.getByRole('link', { name: /Sécurité/ }).click()

    expect(router.state.location.search).toBe('?section=securite')
    await expect.element(screen.getByRole('heading', { level: 1, name: 'Sécurité' })).toBeVisible()
    await expect.element(screen.getByRole('heading', { level: 2, name: 'Mes clés' })).toBeVisible()
    await screen.getByRole('link', { name: 'Paramètres' }).click()
    await expect.element(list.getByRole('link', { name: /Sécurité/ })).toBeVisible()
  })
})
