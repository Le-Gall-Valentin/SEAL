import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { Empreinte } from './Empreinte'

const PANEL = '29E9C1694564624662CCEA21BAE28389594171A501E7BE963EE4D56DFE10C210'

describe('KEY-52 : composant Empreinte de la maquette', () => {
  it('KEY-52 : 16 cases, et un libellé qui cite le début et la fin de l’empreinte', async () => {
    const screen = await render(<Empreinte fingerprint={PANEL} size={20} />)

    const image = screen.getByRole('img', { name: 'Motif de la clé 29E9…C210' })
    const { width, height } = image.element().getBoundingClientRect()
    expect({ width, height }).toEqual({ width: 20, height: 20 })
    expect(image.element().children).toHaveLength(16)
  })

  it.each([
    [16, 2, 4, 12],
    [30, 3, 7, 12],
    [40, 4, 9, 12],
    [64, 6, 14, 13],
    [88, 9, 19, 18],
    [96, 10, 21, 19],
  ] as const)(
    'KEY-52 : à %i px, la marge, le rayon et l’écart aux blocs de la maquette',
    async (size, padding, radius, gap) => {
      const screen = await render(<Empreinte fingerprint={PANEL} size={size} blocks />)

      const image = screen.getByRole('img', { name: 'Motif de la clé 29E9…C210' })
      const style = getComputedStyle(image.element())
      expect([style.width, style.paddingTop, style.borderTopLeftRadius]).toEqual([
        `${String(size)}px`,
        `${String(padding)}px`,
        `${String(radius)}px`,
      ])
      const wrapper = image.element().parentElement ?? document.body
      expect(getComputedStyle(wrapper).columnGap).toBe(`${String(gap)}px`)
    },
  )

  it('KEY-52 : avec les blocs, les 64 chiffres en 16 blocs de 4, police monospace, sur 4 colonnes', async () => {
    const screen = await render(<Empreinte fingerprint={PANEL} size={88} blocks />)

    const image = screen.getByRole('img', { name: 'Motif de la clé 29E9…C210' })
    const blocks = image.element().nextElementSibling ?? document.body
    expect([...blocks.children].map((block) => block.textContent)).toEqual(PANEL.match(/.{4}/g))
    const style = getComputedStyle(blocks)
    expect(style.gridTemplateColumns.split(' ')).toHaveLength(4)
    expect(style.fontFamily).toContain('DM Mono')
    expect([style.fontSize, style.columnGap, style.rowGap]).toEqual(['13px', '12px', '2px'])
  })

  it('KEY-52 : sans les blocs, le motif seul', async () => {
    const screen = await render(<Empreinte fingerprint={PANEL} size={30} />)

    const image = screen.getByRole('img', { name: 'Motif de la clé 29E9…C210' })
    expect(image.element().nextElementSibling).toBeNull()
  })
})
