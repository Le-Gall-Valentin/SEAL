import { describe, expect, it, vi } from 'vitest'
import { listenToFocus } from './focusListener'

describe('ACC-05, ACC-06, ADR 0056 (décision 20) : relecture au retour du focus', () => {
  it('ACC-06 : le retour du focus sur la fenêtre, après l’avoir quittée, prévient TanStack Query', () => {
    const target = new EventTarget()
    const handleFocus = vi.fn()

    listenToFocus(handleFocus, target)
    target.dispatchEvent(new Event('blur'))
    target.dispatchEvent(new Event('focus'))

    expect(handleFocus).toHaveBeenCalledOnce()
  })

  it('ACC-06 : un premier focus sans départ préalable ne relit rien ; le retour de l’onglet visible, si', () => {
    const target = new EventTarget()
    const handleFocus = vi.fn()

    listenToFocus(handleFocus, target)
    target.dispatchEvent(new Event('focus'))
    expect(handleFocus).not.toHaveBeenCalled()

    target.dispatchEvent(new Event('visibilitychange'))
    expect(handleFocus).toHaveBeenCalledOnce()
  })

  it('ACC-06 : après arrêt, plus rien n’est écouté', () => {
    const target = new EventTarget()
    const handleFocus = vi.fn()

    const stop = listenToFocus(handleFocus, target)
    stop()
    target.dispatchEvent(new Event('blur'))
    target.dispatchEvent(new Event('focus'))
    target.dispatchEvent(new Event('visibilitychange'))

    expect(handleFocus).not.toHaveBeenCalled()
  })
})
