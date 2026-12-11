/**
 * ACC-05, ADR 0056 (décision 10) : le verrou de l'écran survit au rechargement de l'onglet. `sessionStorage` ne garde
 * que deux drapeaux, sans aucun secret : l'onglet est verrouillé ; une ré-authentification par fournisseur est partie.
 * Un stockage indisponible ramène au verrou en mémoire, la limite de la décision 4.
 */
const LOCKED = 'seal.screen-locked'
const REAUTH_PENDING = 'seal.screen-locked.reauth'

function read(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function write(key: string, on: boolean): void {
  try {
    if (on) {
      sessionStorage.setItem(key, '1')
    } else {
      sessionStorage.removeItem(key)
    }
  } catch {
    // Stockage indisponible : le verrou reste en mémoire.
  }
}

/** Vrai si l'onglet a été verrouillé et pas encore rouvert par une ré-authentification réussie. */
export function isScreenLocked(): boolean {
  return read(LOCKED)
}

/** Note le verrou de l'onglet ; `false` l'efface, avec l'attente d'un retour du fournisseur. */
export function rememberScreenLock(locked: boolean): void {
  write(LOCKED, locked)
  if (!locked) {
    write(REAUTH_PENDING, false)
  }
}

/** Le verrou part se ré-authentifier chez un fournisseur (ADR 0034) : son retour pourra le lever. */
export function expectReauthReturn(): void {
  write(REAUTH_PENDING, true)
}

/** Vrai si une ré-authentification par fournisseur est partie de cet onglet verrouillé. */
export function isReauthReturnPending(): boolean {
  return read(REAUTH_PENDING)
}

/** Oublie l'attente d'un retour du fournisseur, une fois ce retour examiné. */
export function forgetReauthReturn(): void {
  write(REAUTH_PENDING, false)
}
