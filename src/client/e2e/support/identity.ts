import { type Browser, expect, type Locator, type Page } from '@playwright/test'
import { confirmRecoveryKey } from './account'
import { securityPanel } from './conversation'

// Appareils, connexion et identité des parcours de bout en bout (AUTH-20, KEY-34, KEY-52).

/** Un navigateur neuf, sans cookie ni clé : un appareil de plus. */
export async function newDevice(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext(baseURL === undefined ? {} : { baseURL })
  return context.newPage()
}

/** Identifiant et mot de passe, puis « Se connecter » ; l'écran suivant dépend du compte et de l'appareil. */
export async function signIn(page: Page, login: string, password: string) {
  await page.goto('/connexion')
  await page.getByLabel('Identifiant ou courriel').fill(login)
  await page.getByLabel('Mot de passe', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
}

/**
 * KEY-34 : sur un appareil sans clés, « Clé de récupération perdue ? », puis « Réinitialiser mon identité… » et sa
 * confirmation. Rend la nouvelle clé de récupération, confirmée.
 */
export async function resetIdentity(page: Page): Promise<string> {
  await expect(page.getByRole('heading', { name: 'Clé de récupération perdue ?' })).toBeVisible()
  await page.getByRole('button', { name: 'Réinitialiser mon identité…' }).click()
  await page
    .getByRole('alertdialog', { name: 'Réinitialiser votre identité ?' })
    .getByRole('button', { name: 'Réinitialiser', exact: true })
    .click()
  return confirmRecoveryKey(page)
}

/** Les 16 blocs d'une grille d'empreinte (FingerprintBlocks), séparés par des espaces. */
async function blocksOf(grid: Locator): Promise<string> {
  return grid.evaluate((element) =>
    Array.from(element.children, (cell) => cell.textContent).join(' '),
  )
}

/** KEY-52 : Paramètres › Sécurité, les blocs de « Mes clés », tels que le titulaire les montre à son contact. */
export async function ownBlocks(page: Page): Promise<string> {
  await page.goto('/parametres?section=securite')
  const grid = page
    .getByRole('region', { name: 'Mes clés' })
    .getByRole('group', { name: 'Empreinte de la clé, en blocs de quatre caractères' })
  await expect(grid).toBeVisible()
  return blocksOf(grid)
}

/** KEY-52 : la clé du contact, dans le panneau « Sécurité de la conversation » déjà ouvert. */
export async function theirBlocks(page: Page, displayName: string): Promise<string> {
  // ADR 0017 : le nom est isolé (U+2068, U+2069) dans le libellé de la carte.
  const card = securityPanel(page).getByRole('group', { name: `Clé de ⁨${displayName}⁩` })
  const grid = card.locator('[translate="no"]')
  await expect(grid).toBeVisible()
  return blocksOf(grid)
}
