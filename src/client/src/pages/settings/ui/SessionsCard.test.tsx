import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  type AccountSession,
  AccountSessionsApiProvider,
  type IAccountSessionsApi,
} from '@/entities/account-session'
import { ClockProvider, NetworkError } from '@/shared/lib'
import { SessionsCard } from './SessionsCard'

const NOW = Date.parse('2026-12-09T15:00:00Z')

const CURRENT: AccountSession = {
  id: '0193a000-0000-7000-8000-000000000001',
  current: true,
  createdAt: new Date(NOW - 3_600_000),
  lastActiveAt: new Date(NOW - 600_000),
  browser: 'Firefox',
  os: 'Windows',
  ip: '132.212.18.x',
}
const PHONE: AccountSession = {
  id: '0193a000-0000-7000-8000-000000000002',
  current: false,
  createdAt: new Date(NOW - 7_200_000),
  lastActiveAt: new Date(NOW - 12 * 60_000),
  browser: 'Safari',
  os: 'iOS',
  ip: '70.81.142.x',
}
const UNKNOWN: AccountSession = {
  ...PHONE,
  id: '0193a000-0000-7000-8000-000000000003',
  browser: null,
  os: null,
  ip: null,
}

async function renderCard(
  initial: readonly AccountSession[],
  overrides: Partial<IAccountSessionsApi> = {},
) {
  let sessions = initial
  const calls: string[] = []
  const base: IAccountSessionsApi = {
    sessions: () => Promise.resolve(sessions),
    revoke: (id) => {
      calls.push(`revoke ${id}`)
      sessions = sessions.filter((session) => session.id !== id)
      return Promise.resolve()
    },
    revokeOthers: () => {
      calls.push('others')
      sessions = sessions.filter((session) => session.current)
      return Promise.resolve()
    },
  }
  const api: IAccountSessionsApi = { ...base, ...overrides }
  const screen = await render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AccountSessionsApiProvider api={api}>
        <ClockProvider clock={{ now: () => NOW }}>
          <SessionsCard headingLevel={3} />
        </ClockProvider>
      </AccountSessionsApiProvider>
    </QueryClientProvider>,
  )
  return { screen, calls }
}

describe('pages/settings : carte Sessions actives', () => {
  it('AUTH-54 : « Cette session » d’abord, sans bouton, active maintenant ; les autres datées en minutes', async () => {
    const { screen } = await renderCard([PHONE, CURRENT])

    await expect.element(screen.getByRole('heading', { name: 'Sessions actives' })).toBeVisible()
    const rows = screen.getByRole('listitem')
    await expect
      .element(rows.first())
      .toMatchTextContent(/Firefox · Windows.*Cette session.*132\.212\.18\.x · Active maintenant/)
    await expect
      .element(rows.nth(1))
      .toMatchTextContent(/Safari · iOS.*70\.81\.142\.x · Dernière activité il y a 12 min/)
    await expect
      .element(screen.getByRole('button', { name: 'Révoquer la session Firefox · Windows' }))
      .not.toBeInTheDocument()
  })

  it('AUTH-54 : « Révoquer » retire la ligne', async () => {
    const { screen, calls } = await renderCard([CURRENT, PHONE])

    await screen.getByRole('button', { name: 'Révoquer la session Safari · iOS' }).click()

    await expect.element(screen.getByText('Safari · iOS')).not.toBeInTheDocument()
    expect(calls).toEqual([`revoke ${PHONE.id}`])
  })

  it('AUTH-54 : « Déconnecter les autres sessions » ne garde que la courante, puis disparaît', async () => {
    const { screen, calls } = await renderCard([CURRENT, PHONE, UNKNOWN])

    await expect.element(screen.getByText('Appareil inconnu')).toBeVisible()
    await screen.getByRole('button', { name: 'Déconnecter les autres sessions' }).click()

    await expect.element(screen.getByText('Safari · iOS')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Déconnecter les autres sessions' }))
      .not.toBeInTheDocument()
    expect(calls).toEqual(['others'])
  })

  it('AUTH-54 : une révocation en échec l’annonce et garde la ligne', async () => {
    const { screen } = await renderCard([CURRENT, PHONE], {
      revoke: () => Promise.reject(new NetworkError()),
    })

    await screen.getByRole('button', { name: 'Révoquer la session Safari · iOS' }).click()

    await expect
      .element(screen.getByText('Connexion impossible. Vérifiez votre réseau puis réessayez.'))
      .toBeVisible()
    await expect.element(screen.getByText('Safari · iOS')).toBeVisible()
  })

  it('A10 : la liste illisible annonce « Impossible de charger » ; « Réessayer » la relit', async () => {
    let calls = 0
    const { screen } = await renderCard([CURRENT], {
      sessions: () => {
        calls += 1
        return calls === 1 ? Promise.reject(new NetworkError()) : Promise.resolve([CURRENT])
      },
    })

    // Sous le titre de la carte (h3), l'état prend le niveau suivant.
    await expect
      .element(screen.getByRole('heading', { level: 4, name: 'Impossible de charger' }))
      .toBeVisible()
    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect.element(screen.getByText('Cette session')).toBeVisible()
    expect(screen.getByText('Impossible de charger').elements()).toHaveLength(0)
  })
})
