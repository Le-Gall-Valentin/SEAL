import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { useFocusAfterClose } from './useFocusAfterClose'

function Screen() {
  const [open, setOpen] = useState(false)
  const { target, closed } = useFocusAfterClose(open)
  return (
    <>
      <h1 ref={target} tabIndex={-1}>
        Titre
      </h1>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
        }}
      >
        Ouvrir
      </button>
      {open && (
        <>
          <button
            type="button"
            onClick={() => {
              closed(true)
              setOpen(false)
            }}
          >
            Confirmer
          </button>
          <button
            type="button"
            onClick={() => {
              closed(false)
              setOpen(false)
            }}
          >
            Annuler
          </button>
        </>
      )}
    </>
  )
}

describe('FRD-11, FRD-12, GRP-03, GRP-04 : focus rendu au titre après une confirmation (WCAG 2.4.3)', () => {
  it('FRD-12, GRP-04 : une action faite rend le focus au titre une fois la confirmation fermée', async () => {
    const screen = await render(<Screen />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    await screen.getByRole('button', { name: 'Confirmer' }).click()

    await expect.element(screen.getByRole('heading', { name: 'Titre' })).toHaveFocus()
  })

  it('FRD-12, GRP-04 : une annulation laisse le focus où il est', async () => {
    const screen = await render(<Screen />)
    await screen.getByRole('button', { name: 'Ouvrir' }).click()

    await screen.getByRole('button', { name: 'Annuler' }).click()

    await expect.element(screen.getByRole('heading', { name: 'Titre' })).not.toHaveFocus()
  })
})
