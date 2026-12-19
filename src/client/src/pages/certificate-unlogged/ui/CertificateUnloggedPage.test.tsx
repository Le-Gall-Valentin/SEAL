import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { type ISessionApi, SessionApiProvider } from '@/entities/session'
import { type ILogoutApi, LogoutApiProvider } from '@/features/logout'
import { CertificateUnloggedPage } from './CertificateUnloggedPage'

async function renderPage(logoutApi: ILogoutApi) {
  const sessionApi: ISessionApi = {
    me: () => Promise.resolve(null),
    reloadCsrf: () => Promise.resolve(),
  }
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionApiProvider api={sessionApi}>
        <LogoutApiProvider api={logoutApi}>
          <CertificateUnloggedPage />
        </LogoutApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>,
  )
}

describe('KEY-15 : page « Certificat hors du journal de transparence » (ADR 0059, décision 7)', () => {
  it('KEY-15 : annonce le titre et le texte validés, avec « Se déconnecter » pour seule action', async () => {
    const screen = await renderPage({ logout: () => Promise.resolve() })

    await expect.element(screen.getByRole('alert')).toBeVisible()
    await expect
      .element(
        screen.getByRole('heading', {
          level: 1,
          name: 'Certificat hors du journal de transparence',
        }),
      )
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Le journal public des certificats SEAL ne contient pas le vôtre, ou il a été réécrit : le serveur a peut-être émis une autre clé à votre nom. Par sécurité, SEAL est bloqué : prévenez l’administrateur du serveur.',
        ),
      )
      .toBeVisible()
    expect(screen.getByRole('button').elements()).toHaveLength(1)
    await expect.element(screen.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
  })

  it('AUTH-53 : « Se déconnecter » ferme la session derrière le blocage', async () => {
    const logout = vi.fn(() => Promise.resolve())
    const screen = await renderPage({ logout })

    await screen.getByRole('button', { name: 'Se déconnecter' }).click()

    await vi.waitFor(() => {
      expect(logout).toHaveBeenCalledOnce()
    })
  })

  it('ADR 0059 : « Se déconnecter » prend le style d’action de la carte de Confiance-Cles', async () => {
    const screen = await renderPage({ logout: () => Promise.resolve() })
    const button = screen.getByRole('button', { name: 'Se déconnecter' }).element()
    const card = screen
      .getByRole('region', { name: 'Certificat hors du journal de transparence' })
      .element()

    expect(getComputedStyle(button)).toMatchObject({
      height: '44px',
      backgroundColor: 'rgb(255, 255, 255)',
      color: 'rgb(27, 31, 20)',
      borderRadius: '10px',
    })
    expect(button.getBoundingClientRect().width).toBeLessThan(
      card.getBoundingClientRect().width / 2,
    )
    expect(card.getBoundingClientRect().bottom - button.getBoundingClientRect().bottom).toBe(22)
  })
})
