import { describe, expect, it } from 'vitest'
import { linkedAccountRows } from './linkedAccountRows'

const AT = new Date('2026-12-01T09:30:00Z')
const GITHUB = { provider: 'github', email: null, linkedAt: AT } as const

describe('pages/settings : lignes des comptes liés (ACC-04)', () => {
  it('ACC-04 : les fournisseurs configurés, plus ceux déjà liés, dans l’ordre de la maquette', () => {
    expect(linkedAccountRows(['github', 'google'], [])).toEqual([
      { provider: 'google', identity: null },
      { provider: 'github', identity: null },
    ])
    expect(linkedAccountRows([], [GITHUB])).toEqual([{ provider: 'github', identity: GITHUB }])
  })

  it('ACC-04 : sans fournisseur configuré ni lié, aucune ligne', () => {
    expect(linkedAccountRows([], [])).toEqual([])
  })
})
