import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { LoginMethodsApiProvider } from '@/entities/account'
import { OAuthProvidersApiProvider } from '@/entities/oauth-provider'
import { type Account, SessionApiProvider } from '@/entities/session'
import { ReauthApiProvider } from '@/features/reauthenticate'
import { TotpCard } from './TotpCard'

const ACCOUNT: Account = {
  id: '0192f0c4-7b1a-7cc0-9a51-3f6f8e2d4b10',
  username: 'valentin',
  displayName: 'Valentin',
  email: 'valentin@exemple.ca',
  status: 'ACTIVE',
  verification: null,
  totpEnabled: false,
  recoveryCodesLeft: 0,
}

function renderCard(account: Account) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionApiProvider
        api={{ me: () => Promise.resolve(account), reloadCsrf: () => Promise.resolve() }}
      >
        <LoginMethodsApiProvider
          api={{ loginMethods: () => Promise.reject(new Error('non attendu')) }}
        >
          <OAuthProvidersApiProvider api={{ providers: () => Promise.resolve([]) }}>
            <ReauthApiProvider
              api={{
                reauthenticate: () => Promise.reject(new Error('non attendu')),
                reauthenticateWithCode: () => Promise.reject(new Error('non attendu')),
              }}
            >
              <TotpCard account={account} headingLevel={3} />
            </ReauthApiProvider>
          </OAuthProvidersApiProvider>
        </LoginMethodsApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>,
  )
}

describe('pages/settings : carte Double authentification', () => {
  it('ADR 0055 (décision 6) : désactivée, elle propose « Activer »', async () => {
    const screen = await renderCard(ACCOUNT)

    await expect
      .element(screen.getByRole('heading', { name: 'Double authentification (TOTP)' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Désactivée — seul votre mot de passe ou votre fournisseur vous est demandé.',
        ),
      )
      .toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Activer' })).toBeVisible()
    await expect.element(screen.getByRole('status')).not.toBeInTheDocument()
  })

  it('AUTH-40 : activée, elle propose « Désactiver » et « 10 codes de secours »', async () => {
    const screen = await renderCard({ ...ACCOUNT, totpEnabled: true, recoveryCodesLeft: 10 })

    await expect
      .element(screen.getByText('Activée — un code vous est demandé à chaque connexion.'))
      .toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Désactiver' })).toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toMatchTextContent('Double authentification activée.')
    await expect.element(screen.getByRole('button', { name: '10 codes de secours' })).toBeVisible()
  })

  it.each([
    [9, '9 codes de secours'],
    [1, '1 code de secours'],
    [0, 'Aucun code de secours'],
  ])(
    'AUTH-43, ADR 0055 (décision 14) : %i code(s) restant(s), la pastille dit « %s »',
    async (left, label) => {
      const screen = await renderCard({ ...ACCOUNT, totpEnabled: true, recoveryCodesLeft: left })

      await expect.element(screen.getByRole('button', { name: label })).toBeVisible()
    },
  )
})
