// API publique de la couche app (ADR 0012) : le point d'entrée main.tsx n'importe que ce fichier.
// TRN-22 : la configuration de Zod précède tout module qui construit un schéma.
import './providers/zodConfig'
import './styles/global.css'

export { App } from './App'
export { applySystemTheme, rootErrorOptions } from './providers'
