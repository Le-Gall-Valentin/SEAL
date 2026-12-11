import { describe, expect, it } from 'vitest'
import { applySystemTheme } from './systemTheme'

describe('app : thème avant les préférences (ACC-05, ADR 0024 point 4)', () => {
  it.each([
    [true, 'dark'],
    [false, 'light'],
  ])('ACC-05 : système sombre %s, data-theme="%s" dès le démarrage', (dark, theme) => {
    const root: { dataset: DOMStringMap } = { dataset: {} }

    applySystemTheme(root, { matches: dark })

    expect(root.dataset.theme).toBe(theme)
  })
})
