import type { Page } from '@playwright/test'
import { expect, test } from './support/csp'
import { registerAccount } from './support/account'
import { befriend, createGroup } from './support/conversation'
import { newDevice, resetIdentity, signIn } from './support/identity'

// ADR 0061 (décisions 1, 3 et 7), contre SEAL lancé par docker compose : un membre retiré, puis qui réinitialise son
// identité. Deux inscriptions : la spécification tourne avec la démonstration (@demo), après le redémarrage qui vide
// les compteurs de SEC-10.
const RUN = Date.now().toString(36)
const ADMIN = { username: `admin.${RUN}`, displayName: 'Agathe Admin' }
const FORMER = { username: `ancienne.${RUN}`, displayName: 'Odile Ancienne' }
const PASSWORD = 'phoque-banquise-aurore'
const GROUP = 'Club du jeudi'
const MESSAGE = 'Message d’Odile avant son retrait'

test.describe.configure({ mode: 'serial' })

let admin: Page
let former: Page

async function openGroup(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: new RegExp(GROUP) }).click()
  await expect(page.getByRole('heading', { level: 2, name: GROUP })).toBeVisible()
}

test.describe('@demo ADR 0061 : un ancien membre, retiré puis réinitialisé', () => {
  test('GRP-03 : l’administratrice crée le groupe, l’autre membre y écrit, puis est retirée', async ({
    browser,
    baseURL,
    request,
  }) => {
    // Deux inscriptions, une amitié et un groupe : plus long qu'un test ordinaire.
    test.setTimeout(120_000)
    admin = await newDevice(browser, baseURL)
    former = await newDevice(browser, baseURL)
    await registerAccount(admin, request, {
      email: `${ADMIN.username}@exemple.ca`,
      displayName: ADMIN.displayName,
      password: PASSWORD,
    })
    await registerAccount(former, request, {
      email: `${FORMER.username}@exemple.ca`,
      displayName: FORMER.displayName,
      password: PASSWORD,
    })
    await befriend(admin, ADMIN.displayName, former, FORMER.username)
    await createGroup(admin, GROUP, [{ search: FORMER.username, displayName: FORMER.displayName }])

    await openGroup(former)
    const field = former.getByRole('textbox', { name: /Écrire dans/ })
    await field.fill(MESSAGE)
    await field.press('Enter')
    await expect(former.getByText(MESSAGE)).toBeVisible()

    await openGroup(admin)
    await expect(admin.getByText(MESSAGE)).toBeVisible()
    // Sur ordinateur, le panneau des infos peut rester ouvert depuis la création du groupe.
    const info = admin.getByRole('button', { name: 'Infos du groupe' })
    await expect(info).toHaveAttribute('aria-expanded', /true|false/)
    if ((await info.getAttribute('aria-expanded')) !== 'true') {
      await info.click()
    }
    await admin.getByRole('button', { name: /^Retirer .* du groupe$/ }).click()
    await admin.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click()
    await expect(admin.getByText('1 membre', { exact: false }).first()).toBeVisible()
  })

  test('CNV-07, ADR 0061 (décision 7) : le membre retiré lit « Vous avez été retiré de ce groupe »', async () => {
    await openGroup(former)

    await expect(
      former.getByText(
        'Vous avez été retiré de ce groupe. Vous pouvez relire les messages d’avant votre départ.',
      ),
    ).toBeVisible()
    await expect(former.getByRole('textbox', { name: /Écrire dans/ })).toHaveCount(0)
  })

  test('ADR 0061 (décision 3) : son message reste signé « @identifiant », sceau vérifié', async () => {
    await openGroup(admin)
    const log = admin.getByRole('log')

    await expect(log.getByText(`@${FORMER.username}`, { exact: true })).toBeVisible()
    await log.getByRole('button', { name: 'Signature vérifiée' }).last().click()
    await expect(admin.getByText(`Auteur authentifié · @${FORMER.username}`)).toBeVisible()
  })

  test('ADR 0061 (décision 1), KEY-34 : réinitialisée, son ancien message reste vérifié, jamais « en cours »', async ({
    browser,
    baseURL,
  }) => {
    const fresh = await newDevice(browser, baseURL)
    await signIn(fresh, FORMER.username, PASSWORD)
    await resetIdentity(fresh)

    await openGroup(admin)
    const log = admin.getByRole('log')
    await expect(log.getByText(MESSAGE)).toBeVisible()
    await expect(log.getByRole('img', { name: 'Vérification en cours' })).toHaveCount(0)
    await expect(log.getByRole('button', { name: 'Signature vérifiée' })).toHaveCount(1)
  })

  test('KEY-34, KEY-42, ADR 0061 (décision 11) : l’ancien appareil, réinitialisation attestée, peut effacer ses clés', async () => {
    await former.reload()
    await expect(
      former.getByRole('heading', { level: 1, name: 'Identité SEAL modifiée' }),
    ).toBeVisible()
    await expect(
      former.getByText(/Si vous avez réinitialisé votre identité depuis un autre appareil/),
    ).toBeVisible()
    await former
      .getByRole('button', { name: 'Se déconnecter et effacer les clés de cet appareil' })
      .click()
    await expect(
      former.getByRole('alertdialog', { name: 'Effacer les clés de cet appareil ?' }),
    ).toBeVisible()
  })
})
