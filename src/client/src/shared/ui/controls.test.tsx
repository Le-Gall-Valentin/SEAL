import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { SegmentedControl } from './SegmentedControl'
import { Switch } from './Switch'

function Theme() {
  const [value, setValue] = useState<'light' | 'dark' | 'system'>('dark')
  return (
    <SegmentedControl
      label="Thème"
      value={value}
      onChange={setValue}
      options={[
        { value: 'light', label: 'Clair' },
        { value: 'dark', label: 'Sombre' },
        { value: 'system', label: 'Système' },
      ]}
    />
  )
}

describe('shared/ui : sélecteur segmenté (Parametres-Telephone-Preferences)', () => {
  it('ACC-05 : groupe de boutons radio étiqueté, l’option choisie cochée et seule tabulable', async () => {
    const screen = await render(<Theme />)
    const group = screen.getByRole('radiogroup', { name: 'Thème' })

    await expect.element(group).toBeVisible()
    await expect.element(screen.getByRole('radio', { name: 'Sombre' })).toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'Clair' })).not.toBeChecked()
    await expect
      .element(screen.getByRole('radio', { name: 'Clair' }))
      .toHaveAttribute('tabindex', '-1')
    await expect
      .element(screen.getByRole('radio', { name: 'Sombre' }))
      .toHaveAttribute('tabindex', '0')
  })

  it('ACC-05 : un clic choisit ; les flèches passent à l’option suivante et la choisissent', async () => {
    const screen = await render(<Theme />)

    await screen.getByRole('radio', { name: 'Clair' }).click()
    await expect.element(screen.getByRole('radio', { name: 'Clair' })).toBeChecked()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(screen.getByRole('radio', { name: 'Sombre' })).toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'Sombre' })).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await expect.element(screen.getByRole('radio', { name: 'Système' })).toBeChecked()
  })
})

describe('shared/ui : interrupteur décrit (Parametres-Telephone-Preferences)', () => {
  it('ACC-05 : « Notifications du bureau » porte son explication', async () => {
    const screen = await render(
      <Switch
        label="Notifications du bureau"
        description="Une notification quand un message arrive et que SEAL est en arrière-plan."
        checked
        onChange={() => undefined}
      />,
    )

    await expect
      .element(screen.getByRole('switch', { name: 'Notifications du bureau' }))
      .toHaveAccessibleDescription(
        'Une notification quand un message arrive et que SEAL est en arrière-plan.',
      )
  })
})
