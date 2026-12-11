/**
 * ACC-05, ADR 0024 (point 4) : avant toute préférence lue, et pour les pages montées hors de PreferencesProvider
 * (CryptoGate), le thème suit le système. PreferencesProvider le remplace ensuite.
 */
export function applySystemTheme(
  root: { readonly dataset: DOMStringMap } = document.documentElement,
  scheme: { readonly matches: boolean } = window.matchMedia('(prefers-color-scheme: dark)'),
): void {
  root.dataset.theme = scheme.matches ? 'dark' : 'light'
}
