import { ACTIVITY_EVENTS } from './activityGate'

/** Instant (horloge du système) du dernier geste de l'utilisateur, ou du chargement de la page ; `null` sous Node. */
let lastGestureAt: number | null = null
let installed = false

/**
 * AUTH-52 : suit les gestes de l'utilisateur sur toute la page, une seule fois, pour qu'un écran remonté sans geste
 * (par une réponse du serveur) ne compte pas son montage comme une action.
 */
export function trackGestures(): void {
  // Sous Node (tests du projet node), aucune page à suivre.
  if (installed || typeof globalThis.document === 'undefined') {
    return
  }
  installed = true
  // Le chargement de la page est la première action : un écran remonté longtemps après, sans geste, ne compte pas.
  lastGestureAt = Date.now()
  const gestured = () => {
    lastGestureAt = Date.now()
  }
  for (const type of ACTIVITY_EVENTS) {
    window.addEventListener(type, gestured, { capture: true, passive: true })
  }
  window.addEventListener('focus', gestured)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      gestured()
    }
  })
}

/** Millisecondes écoulées depuis le dernier geste ou le chargement de la page ; `null` hors d'une page (Node). */
export function sinceLastGesture(): number | null {
  return lastGestureAt === null ? null : Math.max(0, Date.now() - lastGestureAt)
}
