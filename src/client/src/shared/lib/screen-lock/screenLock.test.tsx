import { afterEach, describe, expect, it } from 'vitest'
import {
  expectReauthReturn,
  forgetReauthReturn,
  isReauthReturnPending,
  isScreenLocked,
  rememberScreenLock,
} from './screenLock'

describe('ACC-05, ADR 0056 (décision 10) : drapeaux du verrou dans sessionStorage', () => {
  afterEach(() => {
    sessionStorage.clear()
  })

  it('ACC-05 : le verrou noté est relu ; l’effacer oublie aussi l’attente du fournisseur', () => {
    expect(isScreenLocked()).toBe(false)

    rememberScreenLock(true)
    expectReauthReturn()
    expect(isScreenLocked()).toBe(true)
    expect(isReauthReturnPending()).toBe(true)

    rememberScreenLock(false)
    expect(isScreenLocked()).toBe(false)
    expect(isReauthReturnPending()).toBe(false)
  })

  it('ACC-05 : l’attente du fournisseur s’oublie seule, le verrou restant posé ; aucun autre contenu n’est écrit', () => {
    rememberScreenLock(true)
    expectReauthReturn()

    forgetReauthReturn()

    expect(isReauthReturnPending()).toBe(false)
    expect(isScreenLocked()).toBe(true)
    expect(Object.keys(sessionStorage).sort()).toEqual(['seal.screen-locked'])
    expect(sessionStorage.getItem('seal.screen-locked')).toBe('1')
  })
})
