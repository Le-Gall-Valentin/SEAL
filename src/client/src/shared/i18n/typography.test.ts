import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = resolve(import.meta.dirname, '../..')

/** Les fichiers de textes de l'interface : tout fichier qui appelle `defineMessages`, hors tests. */
function messageFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      return messageFiles(path)
    }
    const source = /\.tsx?$/u.test(entry.name) && !entry.name.includes('.test.')
    return source && readFileSync(path, 'utf-8').includes('defineMessages(') ? [path] : []
  })
}

describe('ACC-05, constat 17 de l’audit fonctionnel, ADR 0062 (décision 3) : typographie des guillemets', () => {
  it('une espace insécable suit « et précède », pour qu’aucun guillemet ne reste seul en fin de ligne', () => {
    const offenders = messageFiles(SRC).flatMap((path) => {
      // Les textes seulement : les commentaires gardent l'espace ordinaire (no-irregular-whitespace).
      const text = readFileSync(path, 'utf-8')
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/u.test(line))
        .join('\n')
      return /« | »/u.test(text) ? [relative(SRC, path)] : []
    })
    expect(offenders).toEqual([])
  })
})
