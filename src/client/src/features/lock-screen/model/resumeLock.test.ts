import { describe, expect, it } from 'vitest'
import { staysLocked } from './resumeLock'

const RETURN = {
  stored: true,
  reauthPending: true,
  pathname: '/parametres',
  search: '',
  navigationType: 'navigate',
} as const

describe('ACC-05, ADR 0056 (décision 10) : verrou au chargement de l’onglet', () => {
  it('ACC-05 : un onglet jamais verrouillé s’ouvre', () => {
    expect(staysLocked({ ...RETURN, stored: false, reauthPending: false })).toBe(false)
  })

  it('ACC-05 : un rechargement (F5) d’un onglet verrouillé reste verrouillé, même sur /parametres', () => {
    expect(staysLocked({ ...RETURN, reauthPending: false, navigationType: 'reload' })).toBe(true)
    expect(staysLocked({ ...RETURN, reauthPending: false })).toBe(true)
  })

  it('ACC-05, ADR 0034 : le retour réussi du fournisseur (/parametres, sans paramètre) lève le verrou', () => {
    expect(staysLocked(RETURN)).toBe(false)
  })

  it('ACC-05 : Précédent depuis le fournisseur, un retour refusé ou une autre page laissent verrouillé', () => {
    expect(staysLocked({ ...RETURN, navigationType: 'back_forward' })).toBe(true)
    expect(staysLocked({ ...RETURN, navigationType: 'reload' })).toBe(true)
    expect(staysLocked({ ...RETURN, navigationType: null })).toBe(true)
    expect(staysLocked({ ...RETURN, search: '?erreur=REQUEST_REJECTED' })).toBe(true)
    expect(staysLocked({ ...RETURN, pathname: '/' })).toBe(true)
  })
})
