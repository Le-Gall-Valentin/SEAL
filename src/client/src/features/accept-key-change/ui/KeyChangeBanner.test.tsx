import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { KeyChangeBanner } from './KeyChangeBanner'

describe('features/accept-key-change : alerte de clé modifiée (KEY-51, maquette Etats-Securite)', () => {
  it('KEY-51 : « La clé de Camille a changé » au-dessus du message, « Accepter » au-dessous', async () => {
    const onAccept = vi.fn(() => Promise.resolve(true))
    const screen = await render(
      <KeyChangeBanner name="Camille" onAccept={onAccept}>
        <p>Je suis au labo jusqu’à 16 h.</p>
      </KeyChangeBanner>,
    )

    const notice = screen.getByText(/La clé de .*Camille.* a changé/)
    await expect.element(notice).toBeVisible()
    await expect.element(screen.getByText('Je suis au labo jusqu’à 16 h.')).toBeVisible()
    const accept = screen.getByRole('button', { name: 'Accepter' })
    await accept.click()

    expect(onAccept).toHaveBeenCalledOnce()
    const order = [
      notice.element(),
      screen.getByText('Je suis au labo jusqu’à 16 h.').element(),
      accept.element(),
    ]
    expect(order[0]?.compareDocumentPosition(order[1] as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(order[1]?.compareDocumentPosition(order[2] as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('KEY-51, ADR 0048 (décision 1) : « Comparer les empreintes » attend KEY-52 (P1)', async () => {
    const screen = await render(
      <KeyChangeBanner name="Camille" onAccept={() => Promise.resolve(true)}>
        <p>texte</p>
      </KeyChangeBanner>,
    )

    await expect.element(screen.getByText('Comparer les empreintes')).not.toBeInTheDocument()
  })

  it('KEY-51 : un second clic pendant l’acceptation ne l’envoie pas deux fois', async () => {
    let done: (adopted: boolean) => void = () => undefined
    const onAccept = vi.fn(() => new Promise<boolean>((resolve) => (done = resolve)))
    const screen = await render(
      <KeyChangeBanner name="Camille" onAccept={onAccept}>
        <p>texte</p>
      </KeyChangeBanner>,
    )
    const accept = screen.getByRole('button', { name: 'Accepter' })

    await accept.click()
    await expect.element(accept).toBeDisabled()
    done(true)

    expect(onAccept).toHaveBeenCalledOnce()
    await expect.element(accept).toBeEnabled()
  })

  it('ADR 0048 décision 12 : pour un ancien membre, « La clé d’un ancien membre a changé »', async () => {
    const screen = await render(
      <KeyChangeBanner name={undefined} onAccept={() => Promise.resolve(true)}>
        <p>texte</p>
      </KeyChangeBanner>,
    )

    await expect.element(screen.getByText('La clé d’un ancien membre a changé')).toBeVisible()
  })

  it('ADR 0048 décision 11 : une clé qui n’est plus celle en attente le dit sous « Accepter »', async () => {
    const screen = await render(
      <KeyChangeBanner name="Camille" onAccept={() => Promise.resolve(false)}>
        <p>texte</p>
      </KeyChangeBanner>,
    )

    await screen.getByRole('button', { name: 'Accepter' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Cette clé n’est plus celle en attente.')
  })

  it('KEY-51 : une erreur de stockage ne prétend pas que la clé a changé de nouveau', async () => {
    const screen = await render(
      <KeyChangeBanner name="Camille" onAccept={() => Promise.reject(new Error('IndexedDB'))}>
        <p>texte</p>
      </KeyChangeBanner>,
    )
    const accept = screen.getByRole('button', { name: 'Accepter' })

    await accept.click()
    await expect.element(accept).toBeEnabled()

    expect(screen.getByRole('status').element().textContent).toBe('')
  })
})
