import { type ReactNode, useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { DialogBody, DialogFooter, ModalDialog } from './ModalDialog'

function Harness({
  closable = true,
  tall = false,
  danger = false,
  icon,
  closeButton,
}: {
  readonly closable?: boolean
  readonly tall?: boolean
  readonly danger?: boolean
  readonly icon?: ReactNode
  readonly closeButton?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [closed, setClosed] = useState(0)
  const close = () => {
    setOpen(false)
    setClosed((count) => count + 1)
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
        }}
      >
        Ouvrir
      </button>
      <button type="button">Derrière</button>
      <p>Fermetures : {closed}</p>
      <ModalDialog
        open={open}
        onClose={close}
        closable={closable}
        title="Changer de courriel"
        eyebrow="Étape 1 sur 2"
        subtitle="Cette action est protégée."
        danger={danger}
        icon={icon}
        closeButton={closeButton}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
          }}
        >
          <DialogBody>
            <label>
              Champ
              <input />
            </label>
            {tall && Array.from({ length: 30 }, (_, line) => <p key={line}>Ligne {line + 1}</p>)}
          </DialogBody>
          <DialogFooter
            onCancel={close}
            cancelable={closable}
            submitLabel="Envoyer le code"
            canSubmit
          />
        </form>
      </ModalDialog>
    </>
  )
}

describe('ACC-01, ACC-02, ADR 0035 (point 1) : fenêtre modale des paramètres', () => {
  afterEach(async () => {
    await page.viewport(1280, 800)
  })

  it('ACC-02, ADR 0035 : à l’ouverture, le focus va au premier champ', async () => {
    const screen = await render(<Harness />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    await expect.element(screen.getByLabelText('Champ')).toHaveFocus()
  })

  it('ACC-01, ADR 0024 (point 11) : plus haute que la fenêtre (téléphone en paysage), elle défile jusqu’à ses boutons', async () => {
    await page.viewport(844, 390)
    const screen = await render(<Harness tall />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    const dialog = screen.getByRole('dialog').element()
    expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight)
    // Défilement possible à la main (molette, doigt), pas seulement par programme.
    expect(['auto', 'scroll']).toContain(getComputedStyle(dialog).overflowY)
    const submit = screen.getByRole('button', { name: 'Envoyer le code' })
    submit.element().scrollIntoView()
    const box = submit.element().getBoundingClientRect()
    expect(box.bottom).toBeLessThanOrEqual(390)
    expect(box.top).toBeGreaterThanOrEqual(0)
  })

  it('KEY-34, ADR 0036 (point 3) : une action irréversible met le sous-titre et le bouton d’envoi en --danger', async () => {
    /** Couleur d'un jeton de design (#rrggbb), telle que getComputedStyle la rend. */
    const token = (name: string) => {
      const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
      const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
      return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
    }
    const colors = async (danger: boolean) => {
      const screen = await render(<Harness danger={danger} />)
      await screen.getByRole('button', { name: 'Ouvrir' }).click()
      const subtitle = getComputedStyle(screen.getByText('Cette action est protégée.').element())
      const submit = getComputedStyle(
        screen.getByRole('button', { name: 'Envoyer le code' }).element(),
      )
      const result = [subtitle.color, submit.backgroundColor, submit.color]
      await screen.unmount()
      return result
    }

    expect(await colors(true)).toEqual([token('--danger'), token('--danger'), token('--on-danger')])
    expect(await colors(false)).toEqual([token('--ink-3'), token('--accent'), token('--on-accent')])
  })

  it('KEY-34, ADR 0036 (point 3) : en variante danger, rôle alertdialog, triangle de 44 px et en-tête de Dialogue-Suppression', async () => {
    const token = (name: string) => {
      const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
      const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
      return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
    }
    const danger = await render(<Harness danger />)
    await danger.getByRole('button', { name: 'Ouvrir' }).click()

    const alert = danger.getByRole('alertdialog', { name: 'Changer de courriel' })
    await expect.element(alert).toBeVisible()
    const header = alert.element().querySelector<HTMLElement>(':scope > div')
    const icon = header?.querySelector<HTMLElement>(':scope > span[aria-hidden="true"]')
    expect(icon?.querySelector('svg')).not.toBeNull()
    const iconStyle = getComputedStyle(icon ?? document.body)
    expect([iconStyle.width, iconStyle.height, iconStyle.backgroundColor, iconStyle.color]).toEqual(
      ['44px', '44px', token('--danger-soft'), token('--danger')],
    )
    const headerStyle = getComputedStyle(header ?? document.body)
    expect([headerStyle.paddingTop, headerStyle.paddingBottom, headerStyle.columnGap]).toEqual([
      '22px',
      '14px',
      '14px',
    ])
    await danger.unmount()

    const neutral = await render(<Harness />)
    await neutral.getByRole('button', { name: 'Ouvrir' }).click()
    const dialog = neutral.getByRole('dialog', { name: 'Changer de courriel' })
    await expect.element(dialog).toBeVisible()
    const plain = dialog.element().querySelector<HTMLElement>(':scope > div')
    expect(plain?.querySelector(':scope > span[aria-hidden="true"]')).toBeNull()
    expect(getComputedStyle(plain ?? document.body).paddingTop).toBe('20px')
  })

  it('KEY-42, ADR 0054 (décision 1) : Dialogue-Effacer-Cles : son pictogramme à la place du triangle, sans « Fermer »', async () => {
    const screen = await render(
      <Harness danger icon={<svg data-testid="cle" />} closeButton={false} />,
    )
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    const alert = screen.getByRole('alertdialog', { name: 'Changer de courriel' })
    await expect.element(alert).toBeVisible()
    const icon = alert.element().querySelector(':scope > div > span[aria-hidden="true"]')
    expect(icon?.querySelector('[data-testid="cle"]')).not.toBeNull()
    expect(icon?.querySelectorAll('svg')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Fermer' }).query()).toBeNull()
    // Sans « Fermer », le titre se centre sur le pictogramme de 44 px : 10 px au-dessus, au lieu de 2.
    const heading = alert.element().querySelector<HTMLElement>('h2')?.parentElement
    expect(getComputedStyle(heading ?? document.body).paddingTop).toBe('10px')
    // Échap et « Annuler » ferment toujours.
    await userEvent.keyboard('{Escape}')
    await expect.element(screen.getByText('Fermetures : 1')).toBeVisible()
  })

  it('ADR 0024 (point 11), ADR 0036 : sous 360 px, le triangle décoratif s’efface pour que le titre tienne', async () => {
    await page.viewport(280, 653)
    const screen = await render(<Harness danger />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()
    const alert = screen.getByRole('alertdialog', { name: 'Changer de courriel' })
    await expect.element(alert).toBeVisible()
    const icon = alert
      .element()
      .querySelector<HTMLElement>(':scope > div > span[aria-hidden="true"]')

    expect(getComputedStyle(icon ?? document.body).display).toBe('none')
    await page.viewport(390, 844)
    await expect.poll(() => getComputedStyle(icon ?? document.body).display).toBe('grid')
    await page.viewport(1280, 800)
  })

  it('ACC-02, ADR 0035 : titre, étape et sous-titre ; le reste de la page devient inerte', async () => {
    const screen = await render(<Harness />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    const dialog = screen.getByRole('dialog', { name: 'Changer de courriel' })
    await expect.element(dialog).toBeVisible()
    await expect.element(dialog.getByText('Étape 1 sur 2')).toBeVisible()
    await expect.element(dialog.getByText('Cette action est protégée.')).toBeVisible()
    // Ouverte par showModal : le navigateur rend inerte tout ce qui est hors de la fenêtre.
    expect(dialog.element().matches(':modal')).toBe(true)
  })

  it('ACC-01, ADR 0035 : « Fermer », « Annuler » et Échap ferment ; le focus revient au bouton d’origine', async () => {
    const screen = await render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Ouvrir' })

    await opener.click()
    await screen.getByRole('button', { name: 'Fermer' }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
    await expect.element(opener).toHaveFocus()

    await opener.click()
    await screen.getByRole('button', { name: 'Annuler' }).click()
    await expect.element(screen.getByText('Fermetures : 2')).toBeVisible()

    await opener.click()
    await userEvent.keyboard('{Escape}')
    await expect.element(screen.getByText('Fermetures : 3')).toBeVisible()
    await expect.element(opener).toHaveFocus()
  })

  it('ACC-01, ADR 0035 : pendant un envoi, ni « Fermer », ni « Annuler », ni Échap ne ferment la fenêtre', async () => {
    const screen = await render(<Harness closable={false} />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    await expect.element(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled()
    await expect.element(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    await expect.element(screen.getByRole('dialog')).toBeVisible()
    await expect.element(screen.getByText('Fermetures : 0')).toBeInTheDocument()
  })

  it('ACC-03 : un titre chargé de marques combinantes (nom d’un autre compte) reste dans son cadre', async () => {
    const screen = await render(
      <ModalDialog
        open
        onClose={() => undefined}
        closable
        title={`Quitter Z${'\u0301'.repeat(60)} ?`}
      >
        <p>Corps</p>
      </ModalDialog>,
    )

    const title = screen.getByRole('heading', { level: 2 }).element()
    expect(getComputedStyle(title).overflowY).toBe('hidden')
  })

  it('WCAG 2.4.3 : montée sous condition et retirée ouverte, elle rend le focus au bouton d’origine', async () => {
    function Mounted() {
      const [shown, setShown] = useState(false)
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setShown(true)
            }}
          >
            Ouvrir
          </button>
          {shown && (
            <ModalDialog
              open
              onClose={() => {
                setShown(false)
              }}
              closable
              title="Codes de secours"
            >
              <DialogBody>
                <p>Contenu</p>
              </DialogBody>
              <DialogFooter
                onCancel={() => {
                  setShown(false)
                }}
                cancelable
              />
            </ModalDialog>
          )}
        </>
      )
    }
    const screen = await render(<Mounted />)
    const opener = screen.getByRole('button', { name: 'Ouvrir' })
    await opener.click()
    await expect.element(screen.getByRole('dialog')).toBeVisible()

    await userEvent.keyboard('{Escape}')

    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
    await expect.element(opener).toHaveFocus()
  })

  it('WCAG 2.4.3 : à chaque étape, si le bouton qui avait le focus a disparu, le focus revient à la fenêtre', async () => {
    function Steps() {
      const [step, setStep] = useState(1)
      return (
        <ModalDialog open onClose={() => undefined} closable title="Activer" stepKey={step}>
          <DialogBody>
            {step === 1 ? (
              <button
                type="button"
                onClick={() => {
                  setStep(2)
                }}
              >
                Suivant
              </button>
            ) : (
              <p>Étape 2</p>
            )}
          </DialogBody>
        </ModalDialog>
      )
    }
    const screen = await render(<Steps />)
    const next = screen.getByRole('button', { name: 'Suivant' })
    await next.click()

    await expect.element(screen.getByText('Étape 2')).toBeVisible()
    await expect.element(screen.getByRole('dialog')).toHaveFocus()
  })
})
