// Les tests de composants voient la feuille d'entrée de l'application (jetons, thème, base), comme la page servie.
import './src/app/styles/global.css'
import { afterEach } from 'vitest'
// Le module du verrou directement, et non l'index de shared/lib : des tests remplacent cet index par vi.mock.
import { rememberScreenLock } from './src/shared/lib/screen-lock/screenLock'

// ACC-05, ADR 0056 (décision 10) : les fichiers de tests partagent l'onglet, donc son sessionStorage ; un verrou
// posé par un test (« Verrouiller maintenant ») ne doit pas verrouiller la coque du fichier suivant.
afterEach(() => {
  rememberScreenLock(false)
})
