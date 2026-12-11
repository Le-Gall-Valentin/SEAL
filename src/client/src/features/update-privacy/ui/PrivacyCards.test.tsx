import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { DEFAULT_PRIVACY, type IPrivacyApi, PrivacyApiProvider } from '@/entities/preferences'
import { PrivacyCards } from './PrivacyCards'

type Save = IPrivacyApi['save']

async function show(
  save: Save,
  privacy: IPrivacyApi['privacy'] = () => Promise.resolve(DEFAULT_PRIVACY),
) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PrivacyApiProvider api={{ privacy, save }}>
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

  it('ACC-06, NR-04 : tant que la confidentialité n’est pas lue, rien n’est réglable ni enregistré', async () => {
    const save = vi.fn<Save>((next) => Promise.resolve(next))
    const screen = await show(save, () => new Promise(() => undefined))

    await expect
      .element(screen.getByRole('switch', { name: 'Accusés de lecture' }))
      .not.toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('ACC-06, NR-04 : une lecture en échec affiche « Impossible de charger » et « Réessayer », jamais les défauts', async () => {
    const save = vi.fn<Save>((next) => Promise.resolve(next))
    let fail = true
    const privacy = vi.fn<IPrivacyApi['privacy']>(() =>
      fail
        ? Promise.reject(new Error('réseau'))
        : Promise.resolve({
            invitationPolicy: 'NOBODY',
            readReceipts: false,
            typingIndicators: true,
          }),
    )
    const screen = await show(save, privacy)

    await expect.element(screen.getByText('Impossible de charger')).toBeVisible()
    await expect
      .element(screen.getByRole('switch', { name: 'Accusés de lecture' }))
      .not.toBeInTheDocument()

    fail = false
    await screen.getByRole('button', { name: 'Réessayer' }).click()

    await expect
      .element(screen.getByRole('switch', { name: 'Accusés de lecture' }))
      .not.toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'Personne' })).toBeChecked()
    expect(save).not.toHaveBeenCalled()
  })
})
