import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import type { SendResult } from '../model/sendMessage'
import { Composer } from './Composer'

const OK: SendResult = {
  ok: true,
  senderSeq: 1,
  messageId: 'm',
  serverSeq: 1,
  serverReceivedAt: 0,
  timestampToken: null,
} as unknown as SendResult

const CAMILLE = '0192f7a1-0000-7000-8000-00000000000c'
const firstNameOf = (userId: string) => (userId === CAMILLE ? 'Camille' : undefined)

async function show(
  onSend: (body: string) => Promise<SendResult>,
  variant: 'large' | 'medium' | 'small' = 'large',
) {
  const screen = await render(
    <Composer
      placeholder="Écrire à Camille…"
      onSend={onSend}
      firstNameOf={firstNameOf}
      variant={variant}
    />,
  )
  return { screen, field: screen.getByRole('textbox', { name: 'Écrire à Camille…' }) }
}

describe('features/send-message : composeur (7.5, CNV-02, ADR 0048, maquette Conv-Ordinateur)', () => {
  it('7.5 : Entrée envoie, Maj+Entrée va à la ligne ; le champ se vide à l’accusé', async () => {
    const onSend = vi.fn(() => Promise.resolve(OK))
    const { field } = await show(onSend)

    await userEvent.type(field, 'Bonjour{Shift>}{Enter}{/Shift}Camille')
    expect(onSend).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledExactlyOnceWith('Bonjour\nCamille')
    await expect.element(field).toHaveValue('')
  })

  it('7.5 : un double envoi est impossible pendant l’envoi ; « Envoyer » est désactivé sans texte', async () => {
    let answer: (result: SendResult) => void = () => undefined
    const onSend = vi.fn(() => new Promise<SendResult>((resolve) => (answer = resolve)))
    const { screen, field } = await show(onSend)
    const button = screen.getByRole('button', { name: 'Envoyer' })
    await expect.element(button).toBeDisabled()

    await userEvent.fill(field, 'Salut')
    await button.click()
    await userEvent.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledOnce()

    answer(OK)
    await expect.element(field).toHaveValue('')
  })

  it('7.3 : 4 000 points de code après NFC passent ; au-delà, « 4 000 caractères au plus. », sans envoi', async () => {
    const onSend = vi.fn(() => Promise.resolve(OK))
    const { screen, field } = await show(onSend)

    await userEvent.fill(field, 'a'.repeat(4001))
    await userEvent.keyboard('{Enter}')
    await expect.element(screen.getByRole('alert')).toHaveTextContent('4 000 caractères au plus.')
    expect(onSend).not.toHaveBeenCalled()
    await expect.element(field).toHaveValue('a'.repeat(4001))

    await userEvent.fill(field, 'é'.repeat(4000))
    await userEvent.keyboard('{Enter}')
    expect(onSend).toHaveBeenCalledOnce()
  })

  it.each([
    [
      { ok: false, reason: 'key_unavailable' },
      'Clé indisponible : un membre n’a pas de clé utilisable pour l’instant.',
    ],
    [
      { ok: false, reason: 'key_change_unaccepted', userId: CAMILLE },
      // ADR 0017 : le prénom est isolé de la phrase.
      'La clé de \u2068Camille\u2069 a changé : acceptez-la avant d’écrire.',
    ],
    [
      { ok: false, reason: 'rate_limited', retryAfterSeconds: 12 },
      'Trop de messages. Réessayez dans 12 s.',
    ],
    [
      { ok: false, reason: 'rate_limited', retryAfterSeconds: null },
      'Trop de messages. Réessayez dans 60 s.',
    ],
    [
      { ok: false, reason: 'network' },
      'Envoi impossible : la connexion est coupée. Votre message est gardé ici.',
    ],
    [{ ok: false, reason: 'refused', code: 'ACK_MISMATCH' }, 'Envoi refusé. Réessayez.'],
    [{ ok: false, reason: 'identity_replaced' }, 'Envoi refusé. Réessayez.'],
  ] as const)('ADR 0048 (décision 2) : %j s’annonce, le texte est gardé', async (result, text) => {
    const { screen, field } = await show(() => Promise.resolve(result as SendResult))

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')

    await expect.element(screen.getByRole('alert')).toHaveTextContent(text)
    await expect.element(field).toHaveValue('Mon message')
    await expect.element(field).toBeEnabled()
  })

  it('CNV-02 : « Vous n’êtes plus amis », le composeur se désactive ; le texte reste', async () => {
    const { screen, field } = await show(() =>
      Promise.resolve({ ok: false, reason: 'not_friends' } as SendResult),
    )

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'Vous n’êtes plus amis : vous ne pouvez plus écrire ici. L’historique reste lisible.',
      )
    await expect.element(field).toBeDisabled()
    await expect.element(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  })

  it('Maquettes Conv-Ordinateur, Conv-Tablette et Conv-Telephone-Fil : « Chiffré de bout en bout », et l’aide du clavier sur ordinateur seulement', async () => {
    const large = await show(() => Promise.resolve(OK))
    await expect.element(large.screen.getByText('Chiffré de bout en bout')).toBeVisible()
    await expect
      .element(large.screen.getByText('Entrée pour envoyer · Maj+Entrée pour aller à la ligne'))
      .toBeVisible()
    await large.screen.unmount()

    await small('small')
    await small('medium')
  })

  async function small(variant: 'medium' | 'small') {
    const shown = await show(() => Promise.resolve(OK), variant)
    await expect.element(shown.screen.getByText('Chiffré de bout en bout')).toBeVisible()
    await expect
      .element(shown.screen.getByText('Entrée pour envoyer · Maj+Entrée pour aller à la ligne'))
      .not.toBeInTheDocument()
    await shown.screen.unmount()
  }

  it('Maquettes Conv-Tablette et Conv-Telephone-Fil : marges de 10, 12 et 8 px', async () => {
    const { screen } = await show(() => Promise.resolve(OK), 'medium')
    const form = screen.container.querySelector('form')
    expect(form === null ? null : getComputedStyle(form).padding).toBe('10px 12px 8px')
  })

  // KEY-41 : aucun stockage web n'est atteignable (règle ESLint no-restricted-globals) ; restent l'adresse et le titre.
  it('KEY-41 : le brouillon n’apparaît ni dans l’adresse ni dans le titre du document', async () => {
    const { field } = await show(() => Promise.resolve(OK))

    await userEvent.fill(field, 'brouillon secret')

    expect(`${window.location.href} ${document.title}`).not.toContain('brouillon secret')
  })
})
