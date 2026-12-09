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
})
