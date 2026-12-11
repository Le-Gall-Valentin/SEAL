import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import type { SendResult } from '../model/sendMessage'
import { CurrentPreferencesProvider, DEFAULT_PREFERENCES } from '@/entities/preferences'
import { isolate } from '@/shared/lib'
import { Composer } from './Composer'

const OK: SendResult = {
  ok: true,
  senderSeq: 1,
  messageId: '0193a1b2-0000-7000-8000-000000000001',
  serverSeq: 1,
  serverReceivedAt: 0,
}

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
  it('GRP-13 : un groupe à l’intégrité compromise bloque la saisie, avec la raison de la maquette', async () => {
    const onSend = vi.fn(() => Promise.resolve(OK))
    const screen = await render(
      <Composer
        placeholder="Écrire dans Ski…"
        onSend={onSend}
        firstNameOf={firstNameOf}
        variant="large"
        blocked="Envoi bloqué : intégrité du groupe compromise"
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Écrire dans Ski…' })

    await expect.element(field).toBeDisabled()
    await expect
      .element(field)
      .toHaveAttribute('placeholder', 'Envoi bloqué : intégrité du groupe compromise')
    await expect.element(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('GRP-13, ADR 0053 décision 8 : la raison d’un blocage s’annonce comme description du champ', async () => {
    const screen = await render(
      <Composer
        placeholder="Écrire dans Ski…"
        onSend={() => Promise.resolve(OK)}
        firstNameOf={firstNameOf}
        variant="large"
        blocked="Envoi bloqué : intégrité du groupe compromise"
      />,
    )

    await expect
      .element(screen.getByRole('textbox', { name: 'Écrire dans Ski…' }))
      .toHaveAccessibleDescription('Envoi bloqué : intégrité du groupe compromise')
  })

  it('ADR 0052 décision 3 : une clé changée dans le journal bloque la saisie avec le refus existant du composeur', async () => {
    const screen = await render(
      <Composer
        placeholder="Écrire dans Ski…"
        onSend={() => Promise.resolve(OK)}
        firstNameOf={(userId) => (userId === 'u1' ? 'Camille' : undefined)}
        variant="large"
        blocked={{ keyChangedFor: 'u1' }}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Écrire dans Ski…' })

    await expect.element(field).toBeDisabled()
    await expect
      .element(field)
      .toHaveAttribute(
        'placeholder',
        `La clé de ${isolate('Camille')} a changé : acceptez-la avant d’écrire.`,
      )
  })

  it('CNV-09 : chaque saisie d’un texte signale la frappe ; vider le champ ne la signale pas', async () => {
    const onTyping = vi.fn()
    const screen = await render(
      <Composer
        placeholder="Écrire à Camille…"
        onSend={() => Promise.resolve(OK)}
        onTyping={onTyping}
        firstNameOf={firstNameOf}
        variant="large"
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Écrire à Camille…' })

    await userEvent.type(field, 'Sa')
    expect(onTyping).toHaveBeenCalledTimes(2)
    await userEvent.clear(field)
    await userEvent.type(field, '   ')
    expect(onTyping).toHaveBeenCalledTimes(2)
  })

  it('7.5 : Entrée envoie, Maj+Entrée va à la ligne ; le champ se vide à l’accusé', async () => {
    const onSend = vi.fn(() => Promise.resolve(OK))
    const { field } = await show(onSend)

    await userEvent.type(field, 'Bonjour{Shift>}{Enter}{/Shift}Camille')
    expect(onSend).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledExactlyOnceWith('Bonjour\nCamille')
    await expect.element(field).toHaveValue('')
  })

  it('ACC-05 : « Ctrl+Entrée » envoie ; Entrée va à la ligne ; l’aide du clavier suit', async () => {
    const onSend = vi.fn(() => Promise.resolve(OK))
    const screen = await render(
      <CurrentPreferencesProvider value={{ ...DEFAULT_PREFERENCES, sendWith: 'ctrlEnter' }}>
        <Composer
          placeholder="Écrire à Camille…"
          onSend={onSend}
          firstNameOf={firstNameOf}
          variant="large"
        />
      </CurrentPreferencesProvider>,
    )
    const field = screen.getByRole('textbox', { name: 'Écrire à Camille…' })

    await expect
      .element(screen.getByText('Ctrl+Entrée pour envoyer · Entrée pour aller à la ligne'))
      .toBeVisible()
    await userEvent.type(field, 'Bonjour{Enter}Camille')
    expect(onSend).not.toHaveBeenCalled()
    await userEvent.keyboard('{Control>}{Enter}{/Control}')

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

  it('ADR 0048 décision 16 : pendant l’envoi, le champ est en lecture seule et occupé ; rien de tapé n’est perdu', async () => {
    let answer: (result: SendResult) => void = () => undefined
    const { field } = await show(() => new Promise<SendResult>((resolve) => (answer = resolve)))

    await userEvent.fill(field, 'Premier')
    await userEvent.keyboard('{Enter}')
    await expect.element(field).toHaveAttribute('readonly')
    await expect.element(field).toHaveAttribute('aria-busy', 'true')
    answer(OK)

    await expect.element(field).toHaveValue('')
    await expect.element(field).not.toHaveAttribute('readonly')
  })

  it('A10, ADR 0048 décision 16 : une erreur inattendue s’annonce « Envoi refusé. Réessayez. », le texte gardé', async () => {
    const { screen, field } = await show(() => Promise.reject(new Error('inattendue')))

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')

    await expect.element(screen.getByRole('alert')).toHaveTextContent('Envoi refusé. Réessayez.')
    await expect.element(field).toHaveValue('Mon message')
  })

  it('SEC-10, ADR 0048 décision 16 : après rate_limited, « Envoyer » reste verrouillé jusqu’à l’échéance', async () => {
    const { screen, field } = await show(() =>
      Promise.resolve({ ok: false, reason: 'rate_limited', retryAfterSeconds: 1 } as const),
    )
    const button = screen.getByRole('button', { name: 'Envoyer' })

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')
    await expect.element(screen.getByRole('alert')).toBeVisible()
    await expect.element(button).toBeDisabled()

    await expect.element(button, { timeout: 3_000 }).toBeEnabled()
  })

  it('SEC-10 : pendant le verrou, une frappe ne retire pas l’explication', async () => {
    const { screen, field } = await show(() =>
      Promise.resolve({ ok: false, reason: 'rate_limited', retryAfterSeconds: 30 } as const),
    )

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')
    await expect.element(screen.getByRole('alert')).toBeVisible()
    await userEvent.type(field, ' encore')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('Trop de messages. Réessayez dans 30 s.')
    await expect.element(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  })

  it('SEC-10 : un Retry-After démesuré garde le verrou (délai de minuteur borné)', async () => {
    const { screen, field } = await show(() =>
      Promise.resolve({ ok: false, reason: 'rate_limited', retryAfterSeconds: 3_000_000 } as const),
    )

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')
    await expect.element(screen.getByRole('alert')).toBeVisible()
    await new Promise((resolve) => setTimeout(resolve, 300))

    await expect.element(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  })

  it('ADR 0048 décision 2 : le refus s’affiche sous le champ', async () => {
    const { screen, field } = await show(() =>
      Promise.resolve({ ok: false, reason: 'network' } as const),
    )

    await userEvent.fill(field, 'Mon message')
    await userEvent.keyboard('{Enter}')

    const alert = screen.getByRole('alert').element()
    expect(field.element().compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('ADR 0056 (décision 27) : un message refusé à la reprise revient dans le composeur vide, avec sa raison', async () => {
    const onRestored = vi.fn()
    const screen = await render(
      <Composer
        placeholder="Écrire à Camille…"
        onSend={() => Promise.resolve(OK)}
        firstNameOf={firstNameOf}
        variant="large"
        restore={{
          localId: 'q1',
          body: 'Écrit hors ligne',
          failure: { ok: false, reason: 'refused', code: 'NOT_FOUND' },
        }}
        onRestored={onRestored}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Écrire à Camille…' })

    await expect.element(field).toHaveValue('Écrit hors ligne')
    await expect.element(screen.getByRole('alert')).toBeVisible()
    await vi.waitFor(() => {
      expect(onRestored).toHaveBeenCalledExactlyOnceWith('q1')
    })
  })

  it('ADR 0056 (décision 27) : un brouillon en cours n’est pas écrasé ; le texte refusé attend que le champ se vide', async () => {
    const onRestored = vi.fn()
    const restore = {
      localId: 'q1',
      body: 'Écrit hors ligne',
      failure: { ok: false, reason: 'refused', code: 'NOT_FOUND' },
    } as const
    const view = (withRestore: boolean) => (
      <Composer
        placeholder="Écrire à Camille…"
        onSend={() => Promise.resolve(OK)}
        firstNameOf={firstNameOf}
        variant="large"
        restore={withRestore ? restore : undefined}
        onRestored={onRestored}
      />
    )
    const screen = await render(view(false))
    const field = screen.getByRole('textbox', { name: 'Écrire à Camille…' })
    await userEvent.fill(field, 'Autre chose')

    await screen.rerender(view(true))
    await expect.element(field).toHaveValue('Autre chose')
    expect(onRestored).not.toHaveBeenCalled()

    await userEvent.clear(field)
    await expect.element(field).toHaveValue('Écrit hors ligne')
    await vi.waitFor(() => {
      expect(onRestored).toHaveBeenCalledExactlyOnceWith('q1')
    })
  })

  it('ADR 0056 (décision 27) : un composeur bloqué ne reprend rien ; sa raison reste lisible et la bulle garde la sienne', async () => {
    const onRestored = vi.fn()
    const screen = await render(
      <Composer
        placeholder="Écrire dans Ski…"
        onSend={() => Promise.resolve(OK)}
        firstNameOf={firstNameOf}
        variant="large"
        blocked="Envoi bloqué : intégrité du groupe compromise"
        restore={{
          localId: 'q1',
          body: 'Écrit hors ligne',
          failure: { ok: false, reason: 'refused', code: 'GROUP_UNVERIFIED' },
        }}
        onRestored={onRestored}
      />,
    )
    const field = screen.getByRole('textbox', { name: 'Écrire dans Ski…' })

    await expect.element(field).toHaveValue('')
    await expect
      .element(field)
      .toHaveAttribute('placeholder', 'Envoi bloqué : intégrité du groupe compromise')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(onRestored).not.toHaveBeenCalled()
  })

  it('Maquette Conv-Ordinateur : le cadenas du pied fait 12 px', async () => {
    const { screen } = await show(() => Promise.resolve(OK))

    const lock = screen.getByText('Chiffré de bout en bout').element().querySelector('svg')
    expect(lock?.getAttribute('width')).toBe('12')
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
