import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App, applySystemTheme, rootErrorOptions } from '@/app'

const container = document.getElementById('root')
if (container === null) {
  throw new Error('Élément #root introuvable dans index.html')
}

// ACC-05 : le thème du système avant le premier rendu, jusqu'aux préférences du compte.
applySystemTheme()

createRoot(container, rootErrorOptions(import.meta.env.PROD)).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
