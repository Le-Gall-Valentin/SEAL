import { ROUTES } from '@/shared/config'

/** Ce que l'onglet sait de lui-même à son chargement. */
export interface LoadedTab {
  /** Le verrou était posé (`sessionStorage`). */
  readonly stored: boolean
  /** Une ré-authentification par fournisseur est partie de cet onglet verrouillé. */
  readonly reauthPending: boolean
  readonly pathname: string
  readonly search: string
  /** Type de la navigation qui a chargé le document (`navigate`, `reload`, `back_forward`), s'il est connu. */
  readonly navigationType: string | null
}

/**
 * ACC-05, ADR 0056 (décision 10) : l'onglet chargé reste-t-il verrouillé ? Seul le retour d'une ré-authentification
 * réussie chez le fournisseur le rouvre : une navigation vers `/parametres` sans paramètre, l'adresse exacte où le
 * serveur la renvoie (ADR 0034). Un rechargement, Précédent ou un retour `?erreur=…` le laissent posé.
 */
export function staysLocked(tab: LoadedTab): boolean {
  if (!tab.stored) {
    return false
  }
  const reauthenticated =
    tab.reauthPending &&
    tab.navigationType === 'navigate' &&
    tab.pathname === ROUTES.SETTINGS &&
    tab.search === ''
  return !reauthenticated
}

/** Le document chargé : son adresse, et le type de la navigation qui l'a chargé (API Navigation Timing). */
export interface DocumentLoad {
  readonly pathname: string
  readonly search: string
  readonly navigationType: string | null
}

/** Le chargement du document courant, lu par accès nommé à l'objet global (ADR 0012). */
export function currentDocumentLoad(): DocumentLoad {
  const [entry] = performance.getEntriesByType('navigation')
  return {
    pathname: globalThis.location.pathname,
    search: globalThis.location.search,
    navigationType: entry instanceof PerformanceNavigationTiming ? entry.type : null,
  }
}
