import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import type { MessageStatus } from '../model/receptionRules'
import type { MessageView } from '../model/verifyIncoming'
import { MessageEntry } from './MessageEntry'

const LEA = '0192f7a1-0000-7000-8000-00000000000e'
const at = (hour: number, minute: number) => new Date(2026, 10, 30, hour, minute).getTime()

function view(status: MessageStatus, overrides: Partial<MessageView> = {}): MessageView {
  const shown = !['pending', 'signature_invalid', 'integrity_failed', 'undecryptable'].includes(
    status,
  )
  return {
    messageId: 'm1',
    serverSeq: 3,
    serverReceivedAt: at(12, 40),
    status,
    senderId: shown ? LEA : null,
    claimedSenderId: LEA,
    body: shown ? 'Et prends ta tuque.' : null,
    signerIkPublic: null,
    payloadHash: null,
    recipientIds: null,
    ...overrides,
  }
}

/** Le texte lu, sans les isolats de direction posés autour des noms (ADR 0017). */
function text(element: Element): string {
  return element.textContent.replace(/[⁨⁩]/g, '')
}

const COMMON = { mine: false, first: true, last: true, senderName: 'Léa' }

describe('entities/message : messages du fil (7.7, maquette Etats-Securite et Conv-Ordinateur)', () => {
  it('7.7 : message scellé, son texte, son heure et le sceau vérifié', async () => {
    const screen = await render(<MessageEntry view={view('verified')} {...COMMON} />)

    await expect.element(screen.getByText('Et prends ta tuque.')).toBeVisible()
    await expect.element(screen.getByText('12 h 40')).toBeVisible()
    await expect.element(screen.getByRole('img', { name: 'Signature vérifiée' })).toBeVisible()
  })

  it('NR-04, maquette Conv-Ordinateur : sur son message, « Distribué » puis « Lu » après le sceau', async () => {
    const delivered = await render(
      <MessageEntry view={view('verified')} {...COMMON} mine receipt="delivered" />,
    )
    await expect.element(delivered.getByRole('img', { name: 'Distribué' })).toBeVisible()
    expect(delivered.container.querySelector('[aria-label="Lu"]')).toBeNull()
    await delivered.unmount()

    const read = await render(
      <MessageEntry view={view('verified')} {...COMMON} mine receipt="read" />,
    )
    await expect.element(read.getByRole('img', { name: 'Lu' })).toBeVisible()
    expect(read.container.querySelector('[aria-label="Distribué"]')).toBeNull()
  })

  it('NR-04 : sans accusé vérifié, ni « Distribué » ni « Lu »', async () => {
    const screen = await render(<MessageEntry view={view('verified')} {...COMMON} mine />)

    await expect.element(screen.getByText('12 h 40')).toBeVisible()
    expect(screen.container.querySelector('[aria-label="Lu"], [aria-label="Distribué"]')).toBeNull()
  })

  it('NR-03, maquette Signes : le sceau d’un message vérifié ouvre la carte « Message scellé » et ses actions', async () => {
    const screen = await render(
      <MessageEntry
        view={view('verified', { serverReceivedAt: new Date(2026, 10, 5, 13, 2, 41).getTime() })}
        {...COMMON}
        authorUsername="lea_t"
        sealActions={<button type="button">Action du sceau</button>}
      />,
    )
    const seal = screen.getByRole('button', { name: 'Signature vérifiée' })
    await expect.element(seal).toHaveAttribute('aria-expanded', 'false')

    await seal.click()

    await expect.element(seal).toHaveAttribute('aria-expanded', 'true')
    await expect.element(screen.getByText('Message scellé')).toBeVisible()
    await expect.element(screen.getByText('Chiffré de bout en bout')).toBeVisible()
    // Maquette Signes : « Auteur authentifié · » et l'identifiant forment une seule ligne, coupée comme un texte.
    await expect.element(screen.getByText('Auteur authentifié · @lea_t')).toBeVisible()
    await expect.element(screen.getByText('@lea_t')).toBeVisible()
    await expect.element(screen.getByText('5 nov. 2026 · 13:02:41')).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Action du sceau' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(seal).toHaveAttribute('aria-expanded', 'false')
    await expect.element(seal).toHaveFocus()
  })

  it('WCAG 2.4.3 (audit F8) : carte ouverte au clavier, Tab passe du sceau à ses actions', async () => {
    const screen = await render(
      <MessageEntry
        view={view('verified')}
        {...COMMON}
        authorUsername="lea_t"
        sealActions={<button type="button">Action du sceau</button>}
      />,
    )
    const seal = screen.getByRole('button', { name: 'Signature vérifiée' })
    await seal.click()

    await userEvent.tab()

    await expect.element(screen.getByRole('button', { name: 'Action du sceau' })).toHaveFocus()
  })

  it('Maquette Signes (audit F1, F9) : la carte d’un message reçu court reste à l’écran, flèche vers la bulle, sceau cerclé', async () => {
    // Tailwind ne génère que les classes de l'application : largeur et marges se fixent par le DOM.
    const screen = await render(
      <div data-testid="cadre">
        <MessageEntry view={view('verified', { body: 'Ok' })} {...COMMON} authorUsername="lea_t" />
      </div>,
    )
    const frame = screen.getByTestId('cadre').element()
    frame.style.width = '390px'
    frame.style.paddingTop = '260px'
    frame.style.paddingLeft = '16px'
    expect(frame.getBoundingClientRect().width).toBe(390)
    const seal = screen.getByRole('button', { name: 'Signature vérifiée' })
    expect(getComputedStyle(seal.element()).boxShadow).toBe('none')

    await seal.click()

    const card = screen
      .getByRole('group', { name: 'Message scellé' })
      .element()
      .getBoundingClientRect()
    expect(card.left).toBeGreaterThanOrEqual(16)
    expect(card.right).toBeLessThanOrEqual(390)
    expect(screen.container.querySelector('[data-seal-arrow]')).not.toBeNull()
    expect(getComputedStyle(seal.element()).boxShadow).not.toBe('none')
  })

  it('NR-03 : le sceau d’un message en attente ou en anomalie n’ouvre aucune carte', async () => {
    for (const status of ['pending', 'replayed'] as const) {
      const screen = await render(
        <MessageEntry view={view(status)} {...COMMON} authorUsername="lea_t" />,
      )
      expect(screen.container.querySelector('button')).toBeNull()
      await screen.unmount()
    }
  })

  it('7.7 : en attente, le sceau en pointillés et aucun texte', async () => {
    const screen = await render(<MessageEntry view={view('pending')} {...COMMON} />)

    await expect.element(screen.getByRole('img', { name: 'Vérification en cours' })).toBeVisible()
  })

  it('7.7 : clé modifiée, le texte sous le sceau ambre', async () => {
    const screen = await render(<MessageEntry view={view('key_changed')} {...COMMON} />)

    await expect.element(screen.getByText('Et prends ta tuque.')).toBeVisible()
    await expect.element(screen.getByRole('img', { name: 'Clé modifiée' })).toBeVisible()
  })

  it.each([
    ['gap', 'Un message manque', 'Un message de Léa n’est jamais arrivé entre 12 h 31 et 12 h 40.'],
    ['replayed', 'Message rejoué', 'Ce message de Léa a déjà été reçu une fois.'],
    [
      'clock_skew',
      'Heure douteuse',
      'Ce message de Léa est daté de plus de 5 minutes d’écart avec son arrivée.',
    ],
    [
      'recipients_mismatch',
      'Destinataires inattendus',
      'Ce message de Léa n’était pas adressé exactement aux membres de la conversation.',
    ],
  ] as const)(
    '7.7, ADR 0048 (décisions 2 et 10) : %s, avertissement ambre et explication, sceau vérifié',
    async (status, title, explanation) => {
      const screen = await render(
        <MessageEntry view={view(status)} {...COMMON} gap={{ from: at(12, 31), to: at(12, 40) }} />,
      )

      const warning = screen.getByRole('group', { name: title })
      await expect.element(warning).toBeVisible()
      expect(text(warning.element())).toContain(explanation)
      await expect.element(screen.getByText('Et prends ta tuque.')).toBeVisible()
      await expect.element(screen.getByRole('img', { name: 'Signature vérifiée' })).toBeVisible()
    },
  )

  it('ADR 0048 : sans nom connu, l’explication ambre se dit sans prénom', async () => {
    const screen = await render(
      <MessageEntry view={view('replayed')} {...COMMON} senderName={undefined} />,
    )

    expect(text(screen.getByRole('group', { name: 'Message rejoué' }).element())).toContain(
      'Ce message a déjà été reçu une fois.',
    )
  })

  it('7.7, ADR 0048 (décisions 8 et 9) : signature invalide, rouge, l’émetteur annoncé, l’heure, sans « En savoir plus »', async () => {
    const screen = await render(
      <MessageEntry
        view={view('signature_invalid', { serverReceivedAt: at(9, 25) })}
        {...COMMON}
        claimedUsername="mathis_b"
      />,
    )

    const box = screen.getByRole('group', { name: 'Signature invalide — contenu masqué' })
    await expect.element(box).toBeVisible()
    expect(text(box.element())).toContain(
      'Ce message ne provient peut-être pas de @mathis_b. Il ne sera pas affiché.',
    )
    expect(text(box.element())).toContain('Masqué · 9 h 25')
    await expect.element(screen.getByText('En savoir plus')).not.toBeInTheDocument()
  })

  it('ADR 0048 (décision 8) : un émetteur annoncé hors de la conversation devient « l’expéditeur annoncé »', async () => {
    const screen = await render(<MessageEntry view={view('signature_invalid')} {...COMMON} />)

    expect(
      text(screen.getByRole('group', { name: 'Signature invalide — contenu masqué' }).element()),
    ).toContain(
      'Ce message ne provient peut-être pas de l’expéditeur annoncé. Il ne sera pas affiché.',
    )
  })

  it('7.7 : message altéré, rouge', async () => {
    const screen = await render(<MessageEntry view={view('integrity_failed')} {...COMMON} />)

    const box = screen.getByRole('group', { name: 'Message altéré — contenu masqué' })
    expect(text(box.element())).toContain(
      'Son contenu ne correspond plus à ce qui a été chiffré. Il ne sera pas affiché.',
    )
  })

  it('7.7 : illisible sur cet appareil, gris, sans sceau', async () => {
    const screen = await render(<MessageEntry view={view('undecryptable')} {...COMMON} />)

    await expect.element(screen.getByText('Message illisible sur cet appareil')).toBeVisible()
    expect(screen.container.querySelector('[role="img"]')).toBeNull()
  })

  it.each(['pending', 'signature_invalid', 'integrity_failed', 'undecryptable'] as const)(
    'Échec fermé : à l’état %s, aucun texte du message, attributs compris, même s’il était fourni',
    async (status) => {
      const screen = await render(
        <MessageEntry view={view(status, { body: 'SECRET-123' })} {...COMMON} />,
      )

      const attributes = [...screen.container.querySelectorAll('*')].flatMap((element) =>
        [...element.attributes].map((attribute) => attribute.value),
      )
      expect(screen.container.textContent).not.toContain('SECRET')
      expect(attributes.join(' ')).not.toContain('SECRET')
    },
  )

  it('SEC-02 : un corps HTML s’affiche en texte brut ; une adresse n’est pas un lien', async () => {
    const body = '<img src=x onerror=alert(1)> https://exemple.org'
    const screen = await render(<MessageEntry view={view('verified', { body })} {...COMMON} />)

    await expect.element(screen.getByText(body)).toBeVisible()
    expect(screen.container.querySelector('img, a')).toBeNull()
  })

  it('CNV-05, maquette Conv-Ordinateur : l’auteur en tête d’un groupe, en accent', async () => {
    const screen = await render(
      <MessageEntry view={view('verified')} {...COMMON} author="Inès Côté" />,
    )

    await expect.element(screen.getByText('Inès Côté')).toBeVisible()
  })

  it('Maquette Conv-Telephone-Fil : sur téléphone, le bloc rouge est plus aéré et remplit sa colonne', async () => {
    const screen = await render(
      <MessageEntry view={view('signature_invalid')} {...COMMON} variant="small" />,
    )

    const box = screen.getByRole('group', { name: 'Signature invalide — contenu masqué' }).element()
    const style = getComputedStyle(box)
    expect([style.padding, style.maxWidth, style.fontSize, style.borderRadius]).toEqual([
      '12px 14px',
      '100%',
      '13px',
      '4px 16px 16px',
    ])
  })
})
