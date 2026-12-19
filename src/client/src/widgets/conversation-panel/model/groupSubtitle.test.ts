import { describe, expect, it } from 'vitest'
import { groupSubtitle } from './groupSubtitle'

const format = (list: readonly string[]) => list.join(', ')
const WORDS = { you: 'vous', youAlone: 'Vous' }

describe('CNV-04, CNV-07 : sous-titre d’un groupe', () => {
  it('CNV-04, maquette Conv-Ordinateur : les autres membres, puis « vous »', () => {
    expect(groupSubtitle(['Camille', 'Mathis'], false, format, WORDS)).toBe('Camille, Mathis, vous')
  })

  it('CNV-04, constat 12 de l’audit fonctionnel : seul dans le groupe, « Vous »', () => {
    expect(groupSubtitle([], false, format, WORDS)).toBe('Vous')
  })

  it('CNV-07, maquette Etats-Fil : un ancien membre ne lit que les membres restants', () => {
    expect(groupSubtitle(['Camille'], true, format, WORDS)).toBe('Camille')
  })

  it('CNV-07 : groupe quitté sans aucun membre restant, sous-titre vide', () => {
    expect(groupSubtitle([], true, format, WORDS)).toBe('')
  })
})
