import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { CopyFingerprintButton } from './CopyFingerprintButton'

const PANEL = '29E9C1694564624662CCEA21BAE28389594171A501E7BE963EE4D56DFE10C210'
const BLOCKS = '29E9 C169 4564 6246 62CC EA21 BAE2 8389 5941 71A5 01E7 BE96 3EE4 D56D FE10 C210'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('KEY-10, KEY-52 : copie d’une empreinte (Parametres-Tablette, Securite-Ordinateur)', () => {
  it('KEY-52 : copie les 16 blocs séparés par une espace, sous le libellé donné', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    const screen = await render(
      <CopyFingerprintButton fingerprint={PANEL} label="Copier l’empreinte" className="" />,
    )

    await screen.getByRole('button', { name: 'Copier l’empreinte' }).click()

    expect(writeText).toHaveBeenCalledExactlyOnceWith(BLOCKS)
  })

  it('KEY-52, A10 : un refus du presse-papiers ne change rien à l’écran', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('refus'))
    const screen = await render(
      <CopyFingerprintButton fingerprint={PANEL} label="Copier" className="" />,
    )

    await screen.getByRole('button', { name: 'Copier' }).click()

    await expect.element(screen.getByRole('button', { name: 'Copier' })).toBeVisible()
  })
})
