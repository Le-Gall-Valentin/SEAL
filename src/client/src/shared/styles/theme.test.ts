import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'tailwindcss'
import { describe, expect, it } from 'vitest'

// Le thème compilé par Tailwind lui-même, comme au build : les jetons et le thème de shared/styles.
const STYLES = fileURLToPath(new URL('.', import.meta.url))
const TAILWIND = fileURLToPath(
  new URL('../../../node_modules/tailwindcss/index.css', import.meta.url),
)
const ENTRY = "@import 'tailwindcss';\n@import './tokens.css';\n@import './theme.css';\n"

async function loadStylesheet(id: string, base: string) {
  const path = id === 'tailwindcss' ? TAILWIND : resolve(base, id)
  return { path, base: dirname(path), content: await readFile(path, 'utf-8') }
}

async function rule(candidate: string): Promise<string | undefined> {
  const compiler = await compile(ENTRY, { base: STYLES, loadStylesheet })
  const css = compiler.build([candidate])
  const selector = `.${candidate.replaceAll('.', '\\.')} {`
  const start = css.indexOf(selector)
  return start === -1 ? undefined : css.slice(start, css.indexOf('}', start) + 1)
}

const TOKENS_CSS = readFileSync(resolve(STYLES, 'tokens.css'), 'utf-8')

function names(css: string): string[] {
  return [...css.matchAll(/--([a-z0-9-]+):/g)].map(([, name]) => name ?? '')
}

const TOKENS = [...new Set(names(TOKENS_CSS))]

/** Jetons qui ne sont pas des couleurs : polices et ombres. */
function isColor(name: string): boolean {
  return name !== 'sans' && name !== 'mono' && !name.startsWith('shadow-')
}

describe('ADR 0016 : thème Tailwind sur les jetons de la maquette', () => {
  it('ADR 0016 : chaque couleur de tokens.css a ses classes, et chaque police la sienne', async () => {
    const colors = TOKENS.filter(isColor)
    expect(colors.length).toBeGreaterThan(0)
    for (const name of colors) {
      expect(await rule(`bg-${name}`), name).toContain(`var(--${name})`)
    }
    expect(await rule('font-sans')).toContain('var(--sans)')
    expect(await rule('font-mono')).toContain('var(--mono)')
  })

  it('CNV-05, maquette Conv-Ordinateur : les bulles ont leur coin replié et leur liseré, aux jetons du thème', async () => {
    expect(await rule('bubble-clip-in')).toContain('polygon(11px 0')
    expect(await rule('bubble-clip-out')).toContain('calc(100% - 11px) 0')
    expect(await rule('bubble-fold-in')).toContain('var(--bubble-in-fold)')
    expect(await rule('bubble-fold-out')).toContain('var(--bubble-out-fold)')
    expect(await rule('bubble-edge')).toContain('var(--bubble-edge)')
  })

  it("ADR 0016 : aucune couleur, ombre ni police par défaut de Tailwind n'a de classe", async () => {
    for (const candidate of [
      'bg-red-500',
      'text-white',
      'shadow-lg',
      'inset-shadow-sm',
      'drop-shadow-xl',
      'text-shadow-lg',
      'font-serif',
    ]) {
      expect(await rule(candidate), candidate).toBeUndefined()
    }
  })

  it('ADR 0016 : espacements et rayons en px, sans échelle de texte ni de conteneur en rem', async () => {
    expect(await rule('p-4')).toContain('4px')
    expect(await rule('rounded-xl')).toContain('12px')
    expect(await rule('rounded-lg')).toContain('8px')
    // ADR 0062 (décision 8) : la règle de lint refuse toute taille nommée écrite telle quelle ; ce test la compose pour
    // prouver qu'elle n'existe pas.
    expect(await rule(['text', 'lg'].join('-'))).toBeUndefined()
    expect(await rule('max-w-md')).toBeUndefined()
  })
})

describe('ADR 0024 : thème sombre de la maquette', () => {
  it('ADR 0024 : chaque couleur et chaque ombre du thème clair a sa valeur sombre, sous data-theme="dark" (ACC-05)', () => {
    const [light = '', dark = ''] = TOKENS_CSS.split(":root[data-theme='dark']")
    const themed = names(light).filter((name) => name !== 'sans' && name !== 'mono')

    expect(themed.length).toBeGreaterThan(0)
    expect(names(dark).toSorted()).toEqual(themed.toSorted())
  })

  it('Dialogue-Cle-Recuperation : ombre des dialogues (--shadow-3) et anneau de focus (--focus-ring), clairs et sombres', async () => {
    const [light = '', dark = ''] = TOKENS_CSS.split(":root[data-theme='dark']")

    expect(await rule('shadow-dialog')).toContain('var(--shadow-3)')
    expect(await rule('outline-focus-ring')).toContain('var(--focus-ring)')
    expect(light).toContain(
      '--shadow-3: 0 24px 64px -16px rgba(27, 31, 20, 0.32), 0 4px 12px rgba(27, 31, 20, 0.08);',
    )
    expect(dark).toContain(
      '--shadow-3: 0 24px 64px -16px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(233, 237, 223, 0.06);',
    )
    expect(light).toContain('--focus-ring: #66741c;')
    expect(dark).toContain('--focus-ring: #c4d46e;')
  })

  it('ADR 0029, point 14 : halo du champ actif à 0,24 en clair, la valeur majoritaire de la maquette', () => {
    const [light = '', dark = ''] = TOKENS_CSS.split(":root[data-theme='dark']")

    expect(light).toContain('--focus-glow: rgba(102, 116, 28, 0.24);')
    expect(dark).toContain('--focus-glow: rgba(180, 198, 90, 0.28);')
  })
})

describe('ACC-05 : taille du texte et densité (ADR 0056)', () => {
  const GLOBAL_CSS = readFileSync(resolve(STYLES, '../../app/styles/global.css'), 'utf-8')

  it('ACC-05, ADR 0062 : « Petite » et « Grande » ne changent que le texte, sans zoom ; « Normale » vaut 1', () => {
    expect(GLOBAL_CSS).toMatch(/:root\s*\{\s*--text-scale: 1;/)
    expect(GLOBAL_CSS).toMatch(/:root\[data-text-size='small'\]\s*\{\s*--text-scale: 0\.9;/)
    expect(GLOBAL_CSS).toMatch(/:root\[data-text-size='large'\]\s*\{\s*--text-scale: 1\.15;/)
    expect(GLOBAL_CSS).toMatch(
      /@utility fs-\*\s*\{\s*font-size: calc\(--value\(\[length\]\) \* var\(--text-scale\)\);/,
    )
    expect(GLOBAL_CSS).toContain('font-size: calc(16px * var(--text-scale));')
    expect(GLOBAL_CSS).not.toContain('zoom')
  })

  it('ACC-05 : « Compacte » resserre le fil des messages', () => {
    expect(GLOBAL_CSS).toMatch(/:root\[data-density='compact'\] \[data-thread\] > li\s*\{/)
  })
})
