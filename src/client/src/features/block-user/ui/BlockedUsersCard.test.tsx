import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import type { BlockedUser, IBlocksApi } from '../model/blocksPort'
import { BlocksApiProvider } from '../model/blocksPort'
import { BlockedUsersCard } from './BlockedUsersCard'

const CAMILLE: BlockedUser = {
  userId: '0192f7a1-0000-7000-8000-00000000000c',
  username: 'camille',
  blockedAt: new Date(2026, 11, 3, 10, 0),
}

async function show(api: Partial<IBlocksApi>) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <BlocksApiProvider
        api={{
          block: () => Promise.resolve(),
          unblock: () => Promise.resolve(),
          blocked: () => Promise.resolve([]),
          ...api,
        }}
      >
        <BlockedUsersCard headingLevel={2} />
      </BlocksApiProvider>
    </QueryClientProvider>,
  )
}

describe('FRD-12 : carte « Utilisateurs bloqués » (ADR 0056, point 5)', () => {
  it('FRD-12 : titre, explication et « Aucun utilisateur bloqué. »', async () => {
    const screen = await show({})

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Utilisateurs bloqués' }))
      .toBeVisible()
    await expect
      .element(screen.getByText('Ils ne peuvent plus vous inviter ni vous écrire en direct.'))
      .toBeVisible()
    await expect.element(screen.getByText('Aucun utilisateur bloqué.')).toBeVisible()
  })

  it('FRD-12 : une ligne « @camille », sa date, et « Débloquer » qui la retire', async () => {
    let blocked = [CAMILLE]
    const unblock = vi.fn<IBlocksApi['unblock']>(() => {
      blocked = []
      return Promise.resolve()
    })
    const screen = await show({ blocked: () => Promise.resolve(blocked), unblock })

    await expect.element(screen.getByText('@camille')).toBeVisible()
    await expect.element(screen.getByText('3 déc. 2026')).toBeVisible()
    await screen.getByRole('button', { name: 'Débloquer @camille' }).click()

    await expect.element(screen.getByText('Aucun utilisateur bloqué.')).toBeVisible()
    expect(unblock).toHaveBeenCalledExactlyOnceWith(CAMILLE.userId)
  })

  it('FRD-12, WCAG 2.4.3 : la ligne débloquée disparaît ; le focus passe au titre de la carte', async () => {
    let blocked = [CAMILLE]
    const screen = await show({
      blocked: () => Promise.resolve(blocked),
      unblock: () => {
        blocked = []
        return Promise.resolve()
      },
    })

    await screen.getByRole('button', { name: 'Débloquer @camille' }).click()

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Utilisateurs bloqués' }))
      .toHaveFocus()
  })

  it('FRD-12 : deux déblocages en cours gardent leurs deux boutons désactivés', async () => {
    const SACHA: BlockedUser = {
      ...CAMILLE,
      userId: `${CAMILLE.userId.slice(0, -1)}d`,
      username: 'sacha',
    }
    const screen = await show({
      blocked: () => Promise.resolve([CAMILLE, SACHA]),
      unblock: () => new Promise<void>(() => undefined),
    })

    await screen.getByRole('button', { name: 'Débloquer @camille' }).click()
    await screen.getByRole('button', { name: 'Débloquer @sacha' }).click()

    await expect.element(screen.getByRole('button', { name: 'Débloquer @camille' })).toBeDisabled()
    await expect.element(screen.getByRole('button', { name: 'Débloquer @sacha' })).toBeDisabled()
  })
})
