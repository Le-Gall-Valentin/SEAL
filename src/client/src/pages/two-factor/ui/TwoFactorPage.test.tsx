import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { SessionApiProvider } from '@/entities/session'
import { LogoutApiProvider } from '@/features/logout'
import { TotpLoginApiProvider } from '@/features/totp-login'
import { TwoFactorPage } from './TwoFactorPage'

describe('pages/two-factor : Verification-2FA', () => {
  it('AUTH-24, ADR 0055 (décision 6) : la session qui attend le code a une issue, « Se déconnecter »', async () => {
    const logout = vi.fn(() => Promise.resolve())
    const screen = await render(
      <QueryClientProvider client={new QueryClient()}>
        <SessionApiProvider
          api={{ me: () => Promise.resolve(null), reloadCsrf: () => Promise.resolve() }}
        >
          <LogoutApiProvider api={{ logout }}>
            <TotpLoginApiProvider api={{ verify: () => Promise.resolve() }}>
              <TwoFactorPage />
            </TotpLoginApiProvider>
          </LogoutApiProvider>
        </SessionApiProvider>
      </QueryClientProvider>,
    )

    await screen.getByRole('button', { name: 'Se déconnecter' }).click()

    await expect.poll(() => logout.mock.calls.length).toBe(1)
  })

  it('AUTH-43, ADR 0055 (décision 14) : en mode secours, la consigne change ; le lien ramène au code de l’application', async () => {
    const screen = await render(
      <QueryClientProvider client={new QueryClient()}>
        <SessionApiProvider
          api={{ me: () => Promise.resolve(null), reloadCsrf: () => Promise.resolve() }}
        >
          <LogoutApiProvider api={{ logout: () => Promise.resolve() }}>
            <TotpLoginApiProvider api={{ verify: () => Promise.resolve() }}>
              <TwoFactorPage />
            </TotpLoginApiProvider>
          </LogoutApiProvider>
        </SessionApiProvider>
      </QueryClientProvider>,
    )
    const APP = 'Saisissez le code à 6 chiffres de votre application d’authentification.'
    const RECOVERY = 'Saisissez l’un de vos codes de secours.'
    await expect.element(screen.getByText(APP)).toBeVisible()

    await screen.getByRole('button', { name: 'Utiliser un code de secours' }).click()
    await expect.element(screen.getByText(RECOVERY)).toBeVisible()
    expect(screen.getByText(APP).elements()).toHaveLength(0)

    await screen.getByRole('button', { name: 'Utiliser l’application d’authentification' }).click()
    await expect.element(screen.getByText(APP)).toBeVisible()
    await expect.element(screen.getByLabelText('Code d’authentification — 1/6')).toHaveFocus()
    expect(screen.getByLabelText('Code de secours').elements()).toHaveLength(0)
  })
})
