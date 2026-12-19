import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { focusFirstField } from './focusFirstField'
import { HiddenUsernameField } from './HiddenUsernameField'

describe('AUTH-55, WCAG 2.4.3, ADR 0062 (décisions 6 et 8) : premier champ d’un formulaire', () => {
  it('saute un champ caché, de type hidden, désactivé ou dans un parent masqué', async () => {
    const screen = await render(
      <form data-testid="formulaire">
        <HiddenUsernameField username="valentin" />
        <input type="hidden" name="jeton" value="x" />
        <input aria-label="Désactivé" disabled />
        <div className="hidden">
          <input aria-label="Masqué" />
        </div>
        <textarea aria-label="Message" />
        <input aria-label="Dernier" />
      </form>,
    )

    focusFirstField(screen.getByTestId('formulaire').element())
    await expect.element(screen.getByLabelText('Message')).toHaveFocus()
  })

  it('ne fait rien sans champ visible', async () => {
    const screen = await render(
      <form data-testid="vide">
        <HiddenUsernameField username="valentin" />
      </form>,
    )
    const before = document.activeElement
    focusFirstField(screen.getByTestId('vide').element())
    expect(document.activeElement).toBe(before)
  })

  it('AUTH-55 : l’identifiant caché porte la valeur, sans nom ni focus possible', async () => {
    const screen = await render(
      <form data-testid="f">
        <HiddenUsernameField username="valentin" />
      </form>,
    )
    const field = screen.getByTestId('f').element().querySelector('input')
    expect(field?.getAttribute('autocomplete')).toBe('username')
    expect(field?.getAttribute('value')).toBe('valentin')
    expect(field?.hasAttribute('hidden')).toBe(true)
    expect(field?.hasAttribute('name')).toBe(false)
  })
})
