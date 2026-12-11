import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { DEFAULT_PRIVACY, type IPrivacyApi, PrivacyApiProvider } from '@/entities/preferences'
import { PrivacyCards } from './PrivacyCards'

type Save = IPrivacyApi['save']

async function show(save: Save) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PrivacyApiProvider api={{ privacy: () => Promise.resolve(DEFAULT_PRIVACY), save }}>
        <PrivacyCards headingLevel={2} />
      </PrivacyApiProvider>
    </QueryClientProvider>,
  )
}

describe('ACC-06 : section Confidentialité (ADR 0056, point 5)', () => {
  it('ACC-06 : « Invitations », « Qui peut vous inviter », et les deux interrupteurs décrits, aux défauts', async () => {
    const screen = await show((next) => Promise.resolve(next))

    await expect
      .element(screen.getByRole('heading', { level: 2, name: 'Invitations' }))
      .toBeVisible()
    const who = screen.getByRole('radiogroup', { name: 'Qui peut vous inviter' })
    await expect.element(who.getByRole('radio', { name: 'Tout le monde' })).toBeChecked()
    await expect.element(who.getByRole('radio', { name: 'Personne' })).not.toBeChecked()
    await expect
      .element(screen.getByRole('switch', { name: 'Accusés de lecture' }))
      .toHaveAccessibleDescription('Vos contacts voient quand vous avez lu leurs messages.')
    await expect.element(screen.getByRole('switch', { name: 'Accusés de lecture' })).toBeChecked()
    await expect
      .element(screen.getByRole('switch', { name: 'Indicateur de frappe' }))
      .toHaveAccessibleDescription('Vos contacts voient quand vous écrivez.')
  })

  it('ACC-06 : « Personne » puis accusés coupés enregistrent l’objet entier, dans l’ordre', async () => {
    const save = vi.fn<Save>((next) => Promise.resolve(next))
    const screen = await show(save)

    await screen.getByRole('radio', { name: 'Personne' }).click()
    await screen.getByRole('switch', { name: 'Accusés de lecture' }).click()

    await expect
      .element(screen.getByRole('switch', { name: 'Accusés de lecture' }))
      .not.toBeChecked()
    await vi.waitFor(() => {
      expect(save).toHaveBeenLastCalledWith({
        invitationPolicy: 'NOBODY',
        readReceipts: false,
        typingIndicators: true,
      })
    })
  })

  it('A10 : un échec s’affiche et la valeur du serveur revient', async () => {
    const screen = await show(() => Promise.reject(new Error('réseau')))

    await screen.getByRole('switch', { name: 'Indicateur de frappe' }).click()

    await expect
      .element(screen.getByText('Une erreur inattendue est survenue. Réessayez.'))
      .toBeVisible()
    await expect.element(screen.getByRole('switch', { name: 'Indicateur de frappe' })).toBeChecked()
  })
})
