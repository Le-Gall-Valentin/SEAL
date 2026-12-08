import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { type EraseFailure, useEraseKeys } from '../model/useEraseKeys'
import { EraseKeysButton } from './EraseKeysButton'

vi.mock('../model/useEraseKeys', () => ({ useEraseKeys: vi.fn() }))

function state(
  overrides: Partial<ReturnType<typeof useEraseKeys>> = {},
): ReturnType<typeof useEraseKeys> {
  return {
    pending: false,
    waiting: false,
    failure: null,
    erase: vi.fn(),
    reset: vi.fn(),
    ...overrides,
  }
}

function token(name: string): string {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
}

const BUTTON = 'Se déconnecter et effacer les clés de cet appareil'

describe('KEY-42, ADR 0054 (décision 1) : « Se déconnecter et effacer les clés de cet appareil »', () => {
  it('KEY-42 : le bouton, en --danger, ouvre Dialogue-Effacer-Cles mot pour mot, sans rien effacer', async () => {
    const model = state()
    vi.mocked(useEraseKeys).mockReturnValue(model)
    const screen = await render(<EraseKeysButton variant="nav" />)

    const button = screen.getByRole('button', { name: BUTTON })
    expect(getComputedStyle(button.element()).color).toBe(token('--danger'))
    await button.click()

    const dialog = screen.getByRole('alertdialog', { name: 'Effacer les clés de cet appareil ?' })
    await expect.element(dialog).toBeVisible()
    await expect
      .element(dialog)
      .toHaveAccessibleDescription(
        'Vos clés seront supprimées de cet appareil. Pour relire vos messages ici, il vous faudra votre clé de récupération.',
      )
    await expect.element(screen.getByRole('button', { name: 'Annuler' })).toBeVisible()
    const submit = screen.getByRole('button', { name: 'Effacer et se déconnecter' })
    expect(getComputedStyle(submit.element()).backgroundColor).toBe(token('--danger'))
    expect(screen.getByRole('button', { name: 'Fermer' }).query()).toBeNull()
    expect(model.erase).not.toHaveBeenCalled()
  })

  it('KEY-42 : « Effacer et se déconnecter » lance l’effacement', async () => {
    const model = state()
    vi.mocked(useEraseKeys).mockReturnValue(model)
    const screen = await render(<EraseKeysButton variant="list" />)
    await screen.getByRole('button', { name: BUTTON }).click()

    await screen.getByRole('button', { name: 'Effacer et se déconnecter' }).click()

    expect(model.erase).toHaveBeenCalledTimes(1)
  })

  it('KEY-42 : « Annuler » ferme sans effacer et oublie l’échec affiché', async () => {
    const model = state()
    vi.mocked(useEraseKeys).mockReturnValue(model)
    const screen = await render(<EraseKeysButton variant="nav" />)
    await screen.getByRole('button', { name: BUTTON }).click()

    await screen.getByRole('button', { name: 'Annuler' }).click()

    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument()
    expect(model.reset).toHaveBeenCalled()
    expect(model.erase).not.toHaveBeenCalled()
  })

  it.each<[EraseFailure, string]>([
    [{ kind: 'erase' }, 'Les clés n’ont pas pu être effacées. Réessayez.'],
    [{ kind: 'network' }, 'Connexion impossible. Vérifiez votre réseau puis réessayez.'],
  ])('KEY-42, A10 : l’échec %o s’annonce dans la fenêtre', async (failure, text) => {
    vi.mocked(useEraseKeys).mockReturnValue(state({ failure }))
    const screen = await render(<EraseKeysButton variant="nav" />)
    await screen.getByRole('button', { name: BUTTON }).click()

    await expect.element(screen.getByRole('alert')).toHaveTextContent(text)
  })

  it('KEY-42 : pendant l’effacement, ni « Annuler » ni l’envoi ne répondent', async () => {
    vi.mocked(useEraseKeys).mockReturnValue(state({ pending: true }))
    const screen = await render(<EraseKeysButton variant="nav" />)
    await screen.getByRole('button', { name: BUTTON }).click()

    await expect.element(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    await expect
      .element(screen.getByRole('button', { name: 'Effacer et se déconnecter' }))
      .toBeDisabled()
  })

  it('KEY-42, ADR 0054 (décision 19) : retenue par un autre onglet, le dialogue le dit et attend, sans se fermer', async () => {
    const model = state()
    vi.mocked(useEraseKeys).mockReturnValue(model)
    const screen = await render(<EraseKeysButton variant="nav" />)
    await screen.getByRole('button', { name: BUTTON }).click()
    vi.mocked(useEraseKeys).mockReturnValue(state({ pending: true, waiting: true }))
    await screen.rerender(<EraseKeysButton variant="nav" />)

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Fermez vos autres onglets SEAL pour terminer l’effacement.')
    await expect.element(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
  })
})
