import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  DEFAULT_PREFERENCES,
  type IPreferencesApi,
  type Preferences,
  PreferencesApiProvider,
} from '@/entities/preferences'
import { type Account, type ISessionApi, SessionApiProvider } from '@/entities/session'
import { defineMessages, useDateStyle, useMessages } from '@/shared/i18n'
import { PreferencesProvider } from './PreferencesProvider'

const ACCOUNT: Account = {
  id: '0192f7a1-0000-7000-8000-00000000000a',
  username: 'valentin',
  displayName: 'Valentin',
  email: 'v@exemple.ca',
  status: 'ACTIVE',
  verification: null,
  totpEnabled: false,
  recoveryCodesLeft: 0,
}

const DARK: Preferences = {
  ...DEFAULT_PREFERENCES,
  theme: 'dark',
  language: 'en',
  textSize: 'large',
  density: 'compact',
  timeFormat: 'h12',
}

const labels = defineMessages({ fr: { hello: 'Bonjour' }, en: { hello: 'Hello' } })

function Probe() {
  const t = useMessages(labels)
  const style = useDateStyle()
  return <p>{`${t('hello')} ${style.timeFormat}`}</p>
}

function setup(account: Account | null, preferences: IPreferencesApi['preferences']) {
  const session: ISessionApi = {
    me: () => Promise.resolve(account),
    reloadCsrf: () => Promise.resolve(),
  }
  const api: IPreferencesApi = { preferences, save: (p) => Promise.resolve(p) }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrap = (children: ReactNode) => (
    <QueryClientProvider client={client}>
      <SessionApiProvider api={session}>
        <PreferencesApiProvider api={api}>
          <PreferencesProvider>{children}</PreferencesProvider>
        </PreferencesApiProvider>
      </SessionApiProvider>
    </QueryClientProvider>
  )
  return wrap(<Probe />)
}

const root = document.documentElement

describe('app : préférences appliquées à l’interface (ACC-05, ADR 0056)', () => {
  afterEach(() => {
    for (const name of ['data-theme', 'data-text-size', 'data-density']) {
      root.removeAttribute(name)
    }
  })

  it('ACC-05 : « Sombre » pose data-theme="dark" et le fond #0E120B ; langue, taille, densité et heure suivent', async () => {
    const screen = await render(setup(ACCOUNT, () => Promise.resolve(DARK)))

    await expect.element(screen.getByText('Hello h12')).toBeVisible()
    expect(root.dataset).toMatchObject({ theme: 'dark', textSize: 'large', density: 'compact' })
    expect(root.lang).toBe('en')
    expect(getComputedStyle(document.body).backgroundColor).toBe('rgb(14, 18, 11)')
  })

  it('ACC-05 : un anonyme garde les défauts sans rien demander au serveur', async () => {
    const preferences = vi.fn<IPreferencesApi['preferences']>()
    const screen = await render(setup(null, preferences))

    await expect.element(screen.getByText('Bonjour h24')).toBeVisible()
    expect(preferences).not.toHaveBeenCalled()
    expect(root.dataset).toMatchObject({ textSize: 'normal', density: 'comfortable' })
    expect(root.lang).toBe('fr')
  })

  it('ACC-05 : « Système » suit prefers-color-scheme', async () => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    const screen = await render(setup(ACCOUNT, () => Promise.resolve(DEFAULT_PREFERENCES)))

    await expect.element(screen.getByText('Bonjour h24')).toBeVisible()
    expect(root.dataset.theme).toBe(dark ? 'dark' : 'light')
  })
})
