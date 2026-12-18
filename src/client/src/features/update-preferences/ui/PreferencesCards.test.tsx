import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  DEFAULT_PREFERENCES,
  type IPreferencesApi,
  type Preferences,
  PreferencesApiProvider,
} from '@/entities/preferences'
import { ApiError } from '@/shared/lib'
import { PreferencesCards } from './PreferencesCards'

type Save = IPreferencesApi['save']

async function renderCards(
  save: Save,
  initial: Preferences = DEFAULT_PREFERENCES,
  preferences: IPreferencesApi['preferences'] = () => Promise.resolve(initial),
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const screen = await render(
    <QueryClientProvider client={client}>
      <PreferencesApiProvider api={{ preferences, save }}>
        <PreferencesCards headingLevel={2} />
      </PreferencesApiProvider>
    </QueryClientProvider>,
  )
  return screen
}

const echo: Save = (next) => Promise.resolve(next)

describe('ACC-05 : section Préférences (Parametres-Telephone-Preferences)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('ADR 0061 (décision 9), ACC-05 : l’aide de l’envoi suit le mode choisi', async () => {
    const screen = await renderCards(echo)
    const group = screen.getByRole('radiogroup', { name: 'Envoi des messages' })
    await expect.element(group).toHaveAccessibleDescription('Maj+Entrée ajoute une ligne.')

    await screen.getByRole('radio', { name: 'Ctrl+Entrée' }).click()

    await expect.element(group).toHaveAccessibleDescription('Entrée ajoute une ligne.')
  })

  it('ACC-05 : cartes, libellés et états par défaut de la maquette', async () => {
    const screen = await renderCards(echo)

    for (const heading of ['Apparence', 'Messages', 'Notifications']) {
      await expect.element(screen.getByRole('heading', { name: heading, level: 2 })).toBeVisible()
    }
    const checked = {
      Thème: 'Système',
      Langue: 'Français',
      'Taille du texte': 'Normale',
      'Densité d’affichage': 'Confortable',
      'Envoi des messages': 'Entrée',
      'Format de l’heure': '24 h 14:32',
      'Aperçu du contenu': 'Masquer',
    }
    for (const [group, option] of Object.entries(checked)) {
      await expect
        .element(
          screen.getByRole('radiogroup', { name: group }).getByRole('radio', { name: option }),
        )
        .toBeChecked()
    }
    await expect
      .element(screen.getByRole('radio', { name: 'English' }))
      .toHaveAttribute('lang', 'en')
    await expect.element(screen.getByRole('radio', { name: '12 h 2:32 PM' })).toBeVisible()
    await expect
      .element(screen.getByRole('radiogroup', { name: 'Envoi des messages' }))
      .toHaveAccessibleDescription('Maj+Entrée ajoute une ligne.')
    await expect
      .element(screen.getByRole('switch', { name: 'Notifications du bureau' }))
      .toHaveAccessibleDescription(
        'Une notification quand un message arrive et que SEAL est en arrière-plan.',
      )
    await expect
      .element(screen.getByRole('switch', { name: 'Notifications du bureau' }))
      .not.toBeChecked()
    await expect.element(screen.getByRole('switch', { name: 'Son' })).toBeChecked()
    await expect
      .element(screen.getByRole('radiogroup', { name: 'Aperçu du contenu' }))
      .toHaveAccessibleDescription('Masqué, la notification indique seulement « Nouveau message ».')
    await expect.element(screen.getByText('Nouveau message', { exact: true })).toBeVisible()
    await expect.element(screen.getByText('maintenant', { exact: true })).toBeVisible()
  })

  it('ACC-05 : « Sombre » enregistre l’objet entier et coche aussitôt', async () => {
    const save = vi.fn<Save>(echo)
    const screen = await renderCards(save)

    await screen.getByRole('radio', { name: 'Sombre' }).click()

    await expect.element(screen.getByRole('radio', { name: 'Sombre' })).toBeChecked()
    expect(save).toHaveBeenCalledWith({ ...DEFAULT_PREFERENCES, theme: 'dark' })
  })

  it('ACC-05 : deux choix rapides partent dans l’ordre, le second porte le premier', async () => {
    let release: () => void = () => undefined
    const save = vi.fn<Save>(
      (next) =>
        new Promise((resolve) => {
          release = () => {
            resolve(next)
          }
        }),
    )
    const screen = await renderCards(save)

    await screen.getByRole('radio', { name: 'Sombre' }).click()
    await screen.getByRole('radio', { name: 'Compacte' }).click()
    await expect.element(screen.getByRole('radio', { name: 'Compacte' })).toBeChecked()
    expect(save).toHaveBeenCalledTimes(1)
    release()
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2)
    })
    expect(save).toHaveBeenLastCalledWith({
      ...DEFAULT_PREFERENCES,
      theme: 'dark',
      density: 'compact',
    })
    release()
  })

  it('ACC-05, SEC-01 : une réponse refusée affiche l’erreur et revient à la valeur du serveur', async () => {
    const save = vi.fn<Save>(() => Promise.reject(new ApiError(200, 'INTERNAL_ERROR')))
    const screen = await renderCards(save)

    await screen.getByRole('radio', { name: 'Grande' }).click()

    await expect
      .element(screen.getByText('Une erreur inattendue est survenue. Réessayez.'))
      .toBeVisible()
    await expect.element(screen.getByRole('radio', { name: 'Normale' })).toBeChecked()
  })

  it('ACC-05 : « Afficher » retire l’exemple « Nouveau message »', async () => {
    const screen = await renderCards(echo)

    await screen.getByRole('radio', { name: 'Afficher' }).click()

    expect(screen.getByText('Nouveau message', { exact: true }).elements()).toHaveLength(0)
  })

  it('ACC-05 : « Notifications du bureau » demande la permission du navigateur ; un refus laisse l’interrupteur coupé', async () => {
    const requestPermission = vi.fn(() => Promise.resolve<NotificationPermission>('denied'))
    vi.stubGlobal('Notification', { permission: 'default', requestPermission })
    const save = vi.fn<Save>(echo)
    const screen = await renderCards(save)

    await screen.getByRole('switch', { name: 'Notifications du bureau' }).click()

    await vi.waitFor(() => {
      expect(requestPermission).toHaveBeenCalledTimes(1)
    })
    await expect
      .element(screen.getByRole('switch', { name: 'Notifications du bureau' }))
      .not.toBeChecked()
    expect(save).not.toHaveBeenCalled()
  })

  it('ACC-05 : permission accordée, la préférence est enregistrée', async () => {
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: () => Promise.resolve<NotificationPermission>('granted'),
    })
    const save = vi.fn<Save>(echo)
    const screen = await renderCards(save)

    await screen.getByRole('switch', { name: 'Notifications du bureau' }).click()

    await expect
      .element(screen.getByRole('switch', { name: 'Notifications du bureau' }))
      .toBeChecked()
    expect(save).toHaveBeenCalledWith({
      ...DEFAULT_PREFERENCES,
      notifications: { ...DEFAULT_PREFERENCES.notifications, desktop: true },
    })
  })

  it('ACC-05 : une lecture en échec affiche « Impossible de charger », sans carte réglable', async () => {
    const save = vi.fn<Save>(echo)
    const screen = await renderCards(save, DEFAULT_PREFERENCES, () =>
      Promise.reject(new Error('réseau')),
    )

    await expect.element(screen.getByText('Impossible de charger')).toBeVisible()
    await expect.element(screen.getByRole('radiogroup', { name: 'Thème' })).not.toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })
})
