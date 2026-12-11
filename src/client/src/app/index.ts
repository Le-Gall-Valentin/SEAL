// API publique de la couche app (ADR 0012) : le point d'entrée main.tsx n'importe que ce fichier.
import './styles/global.css'

export { App } from './App'
export { applySystemTheme, rootErrorOptions } from './providers'
