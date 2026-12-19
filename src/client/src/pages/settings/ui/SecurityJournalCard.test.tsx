import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  eventDateLabel,
  type ISecurityEventsApi,
  type SecurityEvent,
  SecurityEventsApiProvider,
  type SecurityEventsPage,
} from '@/entities/security-event'
import { DEFAULT_DATE_STYLE } from '@/shared/i18n'
import { SecurityJournalCard } from './SecurityJournalCard'

const LOGIN: SecurityEvent = {
  id: '0193a000-0000-7000-8000-000000000003',
  type: 'LOGIN_SUCCEEDED',
  occurredAt: new Date('2026-12-17T19:05:00Z'),
  ipPrefix: '132.212.18.x',
  browser: 'Firefox',
  os: 'Windows',
  detail: null,
}
const REFUSED: SecurityEvent = {
  id: '0193a000-0000-7000-8000-000000000002',
  type: 'LOGIN_FAILED',
  occurredAt: new Date('2026-12-17T08:12:00Z'),
  ipPrefix: '185.220.101.x',
  browser: 'Chrome',
  os: 'Linux',
  detail: 'password',
}
const DEVICE_ONLY: SecurityEvent = {
  id: '0193a000-0000-7000-8000-000000000005',
  type: 'LOGOUT',
  occurredAt: new Date('2026-12-16T10:00:00Z'),
  ipPrefix: null,
  browser: 'Firefox',
  os: 'Linux',
  detail: null,
}
const ADDRESS_ONLY: SecurityEvent = {
  id: '0193a000-0000-7000-8000-000000000004',
  type: 'PASSWORD_CHANGED',
  occurredAt: new Date('2026-12-15T10:00:00Z'),
  ipPrefix: '10.0.0.x',
  browser: null,
  os: null,
  detail: null,
}
const LINKED: SecurityEvent = {
  id: '0193a000-0000-7000-8000-000000000001',
  type: 'OAUTH_LINKED',
  occurredAt: new Date('2026-12-02T16:30:00Z'),
  ipPrefix: null,
  browser: null,
  os: null,
  detail: 'github',
}

type Pages = Readonly<Record<string, SecurityEventsPage | Error>>

/** Le texte entier d'une ligne, sans rien avant ni après. */
function exactly(text: string): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('^' + escaped + '$')
}

const dateOf = (event: SecurityEvent) => eventDateLabel(event.occurredAt, DEFAULT_DATE_STYLE)

async function renderCard(pages: Pages, delay: Readonly<Record<string, Promise<void>>> = {}) {
  const calls: string[] = []
  const api: ISecurityEventsApi = {
    async page(before) {
      const key = before ?? 'first'
      calls.push(key)
      await delay[key]
      const page = pages[key]
      if (page === undefined || page instanceof Error) {
        throw page ?? new Error('page inconnue')
      }
      return page
    },
  }
  const screen = await render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SecurityEventsApiProvider api={api}>
        <SecurityJournalCard headingLevel={3} />
      </SecurityEventsApiProvider>
    </QueryClientProvider>,
  )
  return { screen, calls }
}

describe('pages/settings : carte Journal de sécurité (ACC-08, ADR 0058)', () => {
  it('ACC-08 : chaque événement avec son libellé, sa date, son appareil et son adresse tronquée', async () => {
    const { screen } = await renderCard({
      first: { items: [LOGIN, REFUSED, DEVICE_ONLY, ADDRESS_ONLY, LINKED], next: null },
    })

    await expect.element(screen.getByRole('heading', { name: 'Journal de sécurité' })).toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Connexions et changements sensibles de votre compte, conservés 90 jours ; les adresses IP sont tronquées.',
        ),
      )
      .toBeVisible()
    const rows = screen.getByRole('listitem')
    await expect
      .element(rows.first())
      .toHaveTextContent(
        `Connexion${eventDateLabel(LOGIN.occurredAt, DEFAULT_DATE_STYLE)}Firefox · Windows · 132.212.18.x`,
      )
    await expect
      .element(rows.nth(1))
      .toMatchTextContent(
        /^Connexion refusée — mot de passe incorrect.*Chrome · Linux · 185\.220\.101\.x$/,
      )
    // Appareil seul, adresse seule, ni l'un ni l'autre : jamais de « · » orphelin ni d'appareil inventé.
    await expect
      .element(rows.nth(2))
      .toMatchTextContent(exactly(`Déconnexion${dateOf(DEVICE_ONLY)}Firefox · Linux`))
    await expect
      .element(rows.nth(3))
      .toMatchTextContent(exactly(`Mot de passe changé${dateOf(ADDRESS_ONLY)}10.0.0.x`))
    await expect
      .element(rows.nth(4))
      .toMatchTextContent(exactly(`Compte GitHub lié${dateOf(LINKED)}`))
    // Un refus en rouge, le reste dans la couleur du texte.
    await expect
      .element(rows.nth(1).getByText('Connexion refusée — mot de passe incorrect'))
      .toHaveClass('text-danger')
    await expect
      .element(rows.first().getByText('Connexion', { exact: true }))
      .not.toHaveClass('text-danger')
    await expect
      .element(
        screen.getByText('Début du journal : les événements de plus de 90 jours sont effacés.'),
      )
      .toBeVisible()
  })

  it('ACC-08 : « Chargement du journal… », puis « Aucun événement sur les 90 derniers jours. »', async () => {
    let release = () => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const { screen } = await renderCard({ first: { items: [], next: null } }, { first: pending })

    await expect.element(screen.getByRole('status')).toHaveTextContent('Chargement du journal…')
    release()
    await expect
      .element(screen.getByText('Aucun événement sur les 90 derniers jours.'))
      .toBeVisible()
    await expect.element(screen.getByRole('list')).not.toBeInTheDocument()
  })

  it('ACC-08 : « Afficher plus » lit la suite par le curseur, désactivé pendant la lecture', async () => {
    let release = () => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const { screen, calls } = await renderCard(
      {
        first: { items: [LOGIN, REFUSED], next: REFUSED.id },
        [REFUSED.id]: { items: [LINKED], next: null },
      },
      { [REFUSED.id]: pending },
    )

    await screen.getByRole('button', { name: 'Afficher plus' }).click()
    await expect.element(screen.getByRole('button', { name: 'Chargement…' })).toBeDisabled()
    release()
    await expect.element(screen.getByText('Compte GitHub lié')).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Afficher plus' }))
      .not.toBeInTheDocument()
    await expect
      .element(
        screen.getByText('Début du journal : les événements de plus de 90 jours sont effacés.'),
      )
      .toBeVisible()
    expect(calls).toEqual(['first', REFUSED.id])
  })

  it('ACC-08, SEC-01 : une réponse refusée annonce l’erreur, et « Réessayer » relit le journal', async () => {
    const pages: Record<string, SecurityEventsPage | Error> = {
      first: new Error('réponse refusée'),
    }
    const { screen, calls } = await renderCard(pages)

    await expect
      .element(screen.getByRole('alert'))
      .toMatchTextContent(/^Le journal n’a pas pu être chargé\.Réessayer$/)
    await expect.element(screen.getByRole('list')).not.toBeInTheDocument()
    pages.first = { items: [LOGIN], next: null }
    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect.element(screen.getByText('Connexion', { exact: true })).toBeVisible()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
    expect(calls).toEqual(['first', 'first'])
  })

  it('ACC-08 : la suite en échec garde les événements lus et se relit par « Réessayer »', async () => {
    const pages: Record<string, SecurityEventsPage | Error> = {
      first: { items: [LOGIN], next: LOGIN.id },
      [LOGIN.id]: new Error('hors ligne'),
    }
    const delay: Record<string, Promise<void>> = {}
    const { screen, calls } = await renderCard(pages, delay)

    await screen.getByRole('button', { name: 'Afficher plus' }).click()
    await expect.element(screen.getByRole('alert')).toBeVisible()
    await expect.element(screen.getByText('Connexion', { exact: true })).toBeVisible()
    pages[LOGIN.id] = { items: [LINKED], next: null }
    let release = () => {}
    delay[LOGIN.id] = new Promise<void>((resolve) => {
      release = resolve
    })
    await screen.getByRole('button', { name: 'Réessayer' }).click()
    // L'alerte reste pendant la relecture : « Réessayer » est inactif, un double clic n'envoie rien de plus.
    await expect.element(screen.getByRole('button', { name: 'Réessayer' })).toBeDisabled()
    release()

    await expect.element(screen.getByText('Compte GitHub lié')).toBeVisible()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
    expect(calls).toEqual(['first', LOGIN.id, LOGIN.id])
  })
})
