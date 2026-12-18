import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { KeyStoreProvider } from '@/entities/keyring'
import { LogoutApiProvider } from '@/features/logout'
import { IdentityChangedPage } from './IdentityChangedPage'

const reset = vi.hoisted(() => ({ confirmed: false, owners: [] as unknown[] }))
vi.mock('../model/useIdentityReset', () => ({
  useIdentityReset: (owner: unknown) => {
    reset.owners.push(owner)
    return reset.confirmed
  },
}))

const OWNER = { userId: '0193a1b2-0000-7000-8000-000000000001', username: 'camille' }

async function show() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <KeyStoreProvider api={{} as ComponentProps<typeof KeyStoreProvider>['api']}>
        <LogoutApiProvider api={{ logout: () => Promise.resolve() }}>
          <IdentityChangedPage owner={OWNER} />
        </LogoutApiProvider>
      </KeyStoreProvider>
    </QueryClientProvider>,
  )
}

describe('KEY-33, KEY-34 : page « Identité SEAL modifiée »', () => {
  beforeEach(() => {
    reset.confirmed = false
    reset.owners = []
  })

  it('16.1, ADR 0061 (décision 11) : sans réinitialisation attestée, le texte d’Etats-Cles et « Se déconnecter » seul', async () => {
    const screen = await show()
    await expect.element(screen.getByText(/Par sécurité, SEAL est bloqué/)).toBeVisible()
    expect(screen.getByRole('button').elements()).toHaveLength(1)
    expect(reset.owners[0]).toEqual(OWNER)
  })

  it('KEY-42, ADR 0061 (décisions 6, 11 et 12) : réinitialisation attestée, effacer les clés puis se déconnecter, côte à côte', async () => {
    reset.confirmed = true
    const screen = await show()

    await expect
      .element(
        screen.getByText(/Si vous avez réinitialisé votre identité depuis un autre appareil/),
      )
      .toBeVisible()
    const erase = screen.getByRole('button', {
      name: 'Se déconnecter et effacer les clés de cet appareil',
    })
    const logout = screen.getByRole('button', { name: 'Se déconnecter', exact: true })
    await expect.element(erase).toBeVisible()
    expect(screen.getByRole('button').elements()).toHaveLength(2)
    const row = erase.element().closest('.flex-wrap')
    expect(row).not.toBeNull()
    expect(row?.contains(logout.element())).toBe(true)

    // KEY-42 : la confirmation Dialogue-Effacer-Cles s'ouvre depuis la page.
    await erase.click()
    await expect.element(screen.getByRole('alertdialog')).toBeVisible()
  })
})
