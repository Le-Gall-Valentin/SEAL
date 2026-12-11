import { type Listened, WINDOW_EVENTS } from '@/shared/lib'

/**
 * ACC-05, ACC-06, ADR 0056 (décision 20) : écouteur du `focusManager` de TanStack Query. Par défaut, il ne suit que
 * `visibilitychange` ; deux fenêtres visibles côte à côte ne relisaient donc jamais. Le retour du focus sur une fenêtre
 * quittée relit aussi les requêtes périmées, dont les réglages du compte ; un premier focus, sans départ, ne relit rien.
 */
export function listenToFocus(
  handleFocus: () => void,
  target: Listened = WINDOW_EVENTS,
): () => void {
  let left = false
  const onVisibility = () => {
    handleFocus()
  }
  const onBlur = () => {
    left = true
  }
  const onFocus = () => {
    if (left) {
      left = false
      handleFocus()
    }
  }
  target.addEventListener('visibilitychange', onVisibility)
  target.addEventListener('blur', onBlur)
  target.addEventListener('focus', onFocus)
  return () => {
    target.removeEventListener('visibilitychange', onVisibility)
    target.removeEventListener('blur', onBlur)
    target.removeEventListener('focus', onFocus)
  }
}
