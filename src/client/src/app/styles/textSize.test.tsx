import { afterEach, describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
// global.css vient de vitest.setup.browser.ts. Classes déjà employées par l'application : Tailwind ne génère que
// celles qu'il trouve.

function Sample() {
  return (
    <div data-testid="boite" className="w-18 p-4">
      <p data-testid="texte" className="fs-[14.5px] leading-[1.4]">
        Préférences
      </p>
      <a data-testid="herite" href="/parametres">
        Compte
      </a>
    </div>
  )
}

afterEach(() => {
  delete document.documentElement.dataset['textSize']
  document.documentElement.style.removeProperty('font-size')
})

describe('ACC-05, ADR 0062 : la taille du texte ne change que le texte', () => {
  it.each([
    ['small', 13.05],
    ['normal', 14.5],
    ['large', 16.675],
  ] as const)(
    '« %s » : police à %f px, marges et largeur inchangées, sans zoom',
    async (size, expected) => {
      document.documentElement.dataset['textSize'] = size
      const screen = await render(<Sample />)

      const text = getComputedStyle(screen.getByTestId('texte').element())
      const box = screen.getByTestId('boite').element()
      expect(Number.parseFloat(text.fontSize)).toBeCloseTo(expected, 2)
      // Un texte sans taille propre hérite de la taille de base, elle aussi à l'échelle.
      const inherited = getComputedStyle(screen.getByTestId('herite').element()).fontSize
      expect(Number.parseFloat(inherited)).toBeCloseTo((16 * expected) / 14.5, 2)
      expect(getComputedStyle(box).paddingLeft).toBe('16px')
      expect(box.getBoundingClientRect().width).toBe(72)
      expect(getComputedStyle(document.body).zoom).toBe('1')
    },
  )

  it('ACC-05, ADR 0062 (décision 7) : la taille de base suit celle choisie dans le navigateur', async () => {
    // Taille de police par défaut du navigateur portée à 20 px par l'utilisateur.
    document.documentElement.style.setProperty('font-size', '20px')
    document.documentElement.dataset['textSize'] = 'large'
    const screen = await render(<Sample />)

    const inherited = getComputedStyle(screen.getByTestId('herite').element()).fontSize
    expect(Number.parseFloat(inherited)).toBeCloseTo(20 * 1.15, 2)
  })
})
