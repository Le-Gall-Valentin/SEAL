import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import {
  DEFAULT_PREFERENCES,
  type IPreferencesApi,
  PreferencesApiProvider,
} from '@/entities/preferences'
import { AutoLockCard } from './AutoLockCard'

type Save = IPreferencesApi['save']

async function show(save: Save, onLockNow = vi.fn()) {
  const screen = await render(
    <QueryClientProvider client={new QueryClient()}>
      <PreferencesApiProvider
        api={{ preferences: () => Promise.resolve(DEFAULT_PREFERENCES), save }}
      >
        <AutoLockCard headingLevel={3} onLockNow={onLockNow} />
      </PreferencesApiProvider>
    </QueryClientProvider>,
  )
  return { screen, onLockNow }
}

describe('ACC-05, Parametres-Tablette : carte « Verrouillage automatique »', () => {
  it('ACC-05 : titre, texte, « Verrouiller après » à 15 minutes et ses trois choix, mot pour mot', async () => {
    const { screen } = await show((next) => Promise.resolve(next))

    await expect
      .element(screen.getByRole('heading', { level: 3, name: 'Verrouillage automatique' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'Après une période d’inactivité, SEAL masque vos conversations et vous demande de vous authentifier à nouveau : mot de passe, code TOTP ou fournisseur.',
        ),
      )
      .toBeVisible()
    const delay = screen.getByRole('combobox', { name: 'Verrouiller après' })
    await expect.element(delay).toHaveValue('15')
    expect(
      screen
        .getByRole('option')
        .elements()
        .map((option) => option.textContent),
    ).toEqual(['1 minute', '5 minutes', '15 minutes'])
  })

  it('ACC-05 : choisir « 5 minutes » enregistre l’objet entier des préférences', async () => {
    const save = vi.fn<Save>((next) => Promise.resolve(next))
    const { screen } = await show(save)

    await screen.getByRole('combobox', { name: 'Verrouiller après' }).selectOptions('5')

    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledWith({ ...DEFAULT_PREFERENCES, lockAfterMinutes: 5 })
    })
    await expect
      .element(screen.getByRole('combobox', { name: 'Verrouiller après' }))
      .toHaveValue('5')
  })

  it('ACC-05 : « Verrouiller maintenant » verrouille', async () => {
    const { screen, onLockNow } = await show((next) => Promise.resolve(next))

    await screen.getByRole('button', { name: 'Verrouiller maintenant' }).click()

    expect(onLockNow).toHaveBeenCalledOnce()
  })
})
