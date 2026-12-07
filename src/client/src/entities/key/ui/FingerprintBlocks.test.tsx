import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { FingerprintBlocks } from './FingerprintBlocks'

const PANEL = '29E9C1694564624662CCEA21BAE28389594171A501E7BE963EE4D56DFE10C210'

describe('KEY-10, KEY-52 : les 16 blocs d’une empreinte (Parametres-Tablette)', () => {
  it('KEY-52 : 16 blocs de 4 chiffres, sur 4 colonnes, en police monospace, nommés par leur libellé', async () => {
    const screen = await render(
      <FingerprintBlocks
        fingerprint={PANEL}
        label="Empreinte de la clé, en blocs de quatre caractères"
      />,
    )

    const grid = screen.getByRole('group', {
      name: 'Empreinte de la clé, en blocs de quatre caractères',
    })
    await expect.element(grid).toBeVisible()
    const blocks = [...grid.element().children].map((block) => block.textContent)
    expect(blocks).toHaveLength(16)
    expect(blocks[0]).toBe('29E9')
    expect(blocks[15]).toBe('C210')
    const style = getComputedStyle(grid.element())
    expect(style.gridTemplateColumns.split(' ')).toHaveLength(4)
    expect(style.fontFamily).toMatch(/DM Mono/)
  })
})
