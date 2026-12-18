import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from '@playwright/test'
import { expect, test } from './support/csp'
import { confirmRecoveryKey, mailMatch, registerAccount } from './support/account'
import {
  befriend,
  createGroup,
  type Frame,
  recordFrames,
  securityPanel,
} from './support/conversation'
import { sql } from './support/database'
import { newDevice, ownBlocks, resetIdentity, signIn, theirBlocks } from './support/identity'
import { totpCode, totpStep } from './support/totp'

// Écran Paramètres contre SEAL lancé par docker compose (ACC-01 à ACC-03, ADR 0035). La ré-authentification exige
// qu'un facteur ait plus de 10 minutes : elle est éprouvée par les tests du client et du serveur, pas ici.
const RUN = Date.now().toString(36)
const EMAIL = `parametres.${RUN}@exemple.ca`
const NEW_EMAIL = `parametres.neuf.${RUN}@exemple.ca`
const PASSWORD = 'fjord-tuque-raquette'
const NEW_PASSWORD = 'raquette-sous-la-neige'
const PHONE_USERNAME = `telephone.${RUN}`

// ADR 0038 : la suite crée déjà 5 comptes, la limite d'inscription est de 5 par heure et par IP. Le parcours des amis
// réutilise donc les deux comptes de ce fichier : les tests partagent leurs pages, dans l'ordre.
test.describe.configure({ mode: 'serial' })

let desktop: Page
let phone: Page
/** KEY-30 : la clé de récupération du téléphone, notée à l'inscription puis régénérée (KEY-35). */
let phoneRecoveryKey = ''

test.beforeAll(async ({ browser }, testInfo) => {
  desktop = await newDevice(browser, testInfo.project.use.baseURL)
  phone = await newDevice(browser, testInfo.project.use.baseURL)
})

test.afterAll(async () => {
  await desktop.context().close()
  await phone.context().close()
})

test('ACC-03, ACC-02, ACC-01, AUTH-53 : nom affiché, courriel par code, mot de passe, puis reconnexion avec les nouveaux', async ({
  request,
}) => {
  const page = desktop
  await registerAccount(page, request, {
    email: EMAIL,
    displayName: 'Paramètres Essai',
    password: PASSWORD,
  })

  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Paramètres' })
    .click()
  await expect(page).toHaveURL(/\/parametres$/)
  await expect(page.getByRole('heading', { level: 2, name: 'Compte' })).toBeVisible()

  // ACC-03
  await page.getByLabel('Nom affiché', { exact: true }).fill('Léa Tremblay')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText('Nom affiché enregistré.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Mon profil' })).toHaveText('LT')

  // ACC-02 : la session vient de s'ouvrir, son facteur a moins de 10 minutes.
  const since = Date.now() - 2_000
  await page.getByRole('button', { name: 'Changer de courriel' }).click()
  await page.getByLabel('Nouveau courriel', { exact: true }).fill(NEW_EMAIL)
  await page.getByRole('button', { name: 'Envoyer le code' }).click()
  await expect(page.getByRole('dialog', { name: 'Saisissez le code' })).toBeVisible()
  const code = await mailMatch(
    request,
    NEW_EMAIL,
    /code de vérification SEAL : ([0-9]{6})\./,
    since,
  )
  await page.getByLabel('Chiffre 1 sur 6', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText(NEW_EMAIL, { exact: true })).toBeVisible()
  await expect(page.getByText('Courriel changé.')).toBeVisible()
  await mailMatch(request, EMAIL, /(Votre courriel SEAL a été changé|est désormais)/, since)

  // ACC-01
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  const dialog = page.getByRole('dialog', { name: 'Changer le mot de passe' })
  await dialog.getByLabel('Mot de passe actuel', { exact: true }).fill(PASSWORD)
  await dialog.getByLabel('Nouveau mot de passe', { exact: true }).fill(NEW_PASSWORD)
  await dialog.getByLabel('Confirmer le mot de passe', { exact: true }).fill(NEW_PASSWORD)
  await dialog.getByRole('button', { name: 'Changer le mot de passe' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Mot de passe changé.')).toBeVisible()

  // La session gardée sous un nouvel identifiant sert encore : une requête non sûre passe.
  await page.getByLabel('Nom affiché', { exact: true }).fill('Léa Tremblay-Roy')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText('Nom affiché enregistré.')).toBeVisible()

  // AUTH-53, puis connexion par la nouvelle adresse et le nouveau mot de passe, sur le même appareil.
  await page
    .getByRole('navigation', { name: 'Sections des paramètres' })
    .getByRole('button', { name: 'Se déconnecter', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible()
  await page.getByLabel('Identifiant ou courriel').fill(NEW_EMAIL)
  await page.getByLabel('Mot de passe', { exact: true }).fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
})

test('ACC-08, ADR 0058 : une connexion refusée puis la reconnexion apparaissent dans le journal, adresse tronquée', async ({
  browser,
}, testInfo) => {
  // Une tentative refusée depuis un autre appareil, sans toucher à la session de Léa.
  const other = await newDevice(browser, testInfo.project.use.baseURL)
  await signIn(other, NEW_EMAIL, 'mauvais-mot-de-passe-1')
  await expect(other.getByRole('alert')).toBeVisible()
  await other.context().close()

  const page = desktop
  await page.goto('/parametres?section=securite')
  const journal = page.getByRole('region', { name: 'Journal de sécurité' })
  await expect(journal).toBeVisible()
  const rows = journal.getByRole('listitem')
  await expect(rows.first()).toContainText('Connexion refusée — mot de passe incorrect')
  await expect(rows.first()).toContainText(/\d+\.\d+\.\d+\.x$/)
  await expect(rows.nth(1)).toContainText(/^Connexion\d/)
  await expect(journal.getByText('Mot de passe changé', { exact: true })).toBeVisible()
  await expect(journal.getByText('Adresse courriel changée', { exact: true })).toBeVisible()
  await expect(journal.getByText('Compte créé', { exact: true })).toBeVisible()
  await expect(
    journal.getByText('Début du journal : les événements de plus de 90 jours sont effacés.'),
  ).toBeVisible()
})

test('ACC-03, ADR 0035 : sur téléphone, la liste des sections puis la sous-page Compte, sans barre du bas', async ({
  request,
}) => {
  const page = phone
  await page.setViewportSize({ width: 390, height: 844 })
  phoneRecoveryKey = await registerAccount(page, request, {
    email: `${PHONE_USERNAME}@exemple.ca`,
    displayName: 'Essai Téléphone',
    password: PASSWORD,
  })

  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Paramètres' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Sections des paramètres' })
    .getByRole('link', { name: /Compte/ })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Compte' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeHidden()
  // Aucun défilement horizontal (ADR 0024, point 11).
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('link', { name: 'Paramètres' }).click()
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
})

test('FRD-01, FRD-04, FRD-11, ADR 0038 : inviter, voir le compteur, accepter, retirer ; feuille du téléphone', async () => {
  // Le téléphone est déjà sur Amis, et son utilisateur vient d'agir (AUTH-52, ADR 0043 point 4).
  await phone.goto('/amis')
  await expect(phone.getByRole('heading', { name: 'Pas encore d’amis' })).toBeVisible()
  await phone.mouse.move(10, 10)

  // L'ordinateur invite le téléphone depuis l'aside.
  await desktop.goto('/amis')
  await expect(desktop.getByRole('heading', { name: 'Pas encore d’amis' })).toBeVisible()
  await desktop.getByLabel('Identifiant').fill(`@${PHONE_USERNAME.toUpperCase()}`)
  await desktop.getByRole('button', { name: 'Envoyer l’invitation' }).click()
  await expect(desktop.getByRole('status')).toContainText(
    `Invitation envoyée à @${PHONE_USERNAME}.`,
  )

  // FRD-04, TRN-10 : la pastille du téléphone se met à jour sans recharger la page, puis il accepte.
  await expect(phone.getByRole('link', { name: 'Amis, 1 invitation' })).toBeVisible()
  await phone.goto('/amis?onglet=invitations')
  await phone.getByRole('button', { name: 'Accepter — Léa Tremblay-Roy' }).click()
  await expect(phone.getByText('Aucune invitation reçue.')).toBeVisible()

  // L'ordinateur voit son ami, puis le retire après confirmation.
  await desktop.goto('/amis')
  await desktop.getByRole('button', { name: 'Plus d’actions — Essai Téléphone' }).click()
  await desktop.getByRole('menuitem', { name: 'Retirer des amis' }).click()
  await desktop.getByRole('button', { name: 'Retirer', exact: true }).click()
  await expect(desktop.getByRole('heading', { name: 'Pas encore d’amis' })).toBeVisible()

  // Feuille du téléphone : identifiant inexistant, sans défilement horizontal.
  await phone.goto('/amis')
  await phone.getByRole('button', { name: 'Ajouter un ami' }).first().click()
  const sheet = phone.getByRole('dialog', { name: 'Ajouter un ami' })
  await sheet.getByLabel('Identifiant').fill('personne.inconnue')
  await sheet.getByRole('button', { name: 'Envoyer l’invitation' }).click()
  await expect(sheet.getByRole('alert')).toContainText(
    'Aucun utilisateur ne porte l’identifiant @personne.inconnue.',
  )
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('CNV-01, CNV-03, GRP-03, ADR 0041 : directe depuis Amis, groupe, renommage, rechargement, départ', async () => {
  // Le parcours précédent a retiré l'amitié : les deux comptes redeviennent amis.
  await befriend(desktop, 'Léa Tremblay-Roy', phone, PHONE_USERNAME)

  // CNV-01 : la directe s'ouvre depuis Amis, à l'adresse de la conversation.
  await desktop.goto('/amis')
  // ADR 0017 : le nom de l'ami est isolé (U+2068, U+2069) dans le libellé.
  await desktop.getByRole('button', { name: /^Envoyer un message — .Essai Téléphone.$/u }).click()
  await expect(desktop).toHaveURL(/\/\?conversation=[0-9a-f-]{36}$/u)
  await expect(desktop.getByRole('heading', { level: 2, name: 'Essai Téléphone' })).toBeVisible()
  // KEY-52, ADR 0054 (décision 13) : sans aucun message, la clé du contact est déjà là, prête à comparer.
  await expect(
    desktop.getByRole('button', {
      name: /^Clé de .Essai. non vérifiée — comparer les empreintes$/u,
    }),
  ).toBeVisible()

  // CNV-03, GRP-01 : un groupe à deux, depuis « Nouvelle conversation ».
  await createGroup(desktop, 'Raquette du dimanche', [
    { search: 'essai', displayName: 'Essai Téléphone' },
  ])
  await expect(
    desktop.getByText(
      'Vous ne voyez que les messages envoyés depuis votre arrivée dans le groupe.',
    ),
  ).toBeVisible()

  // GRP-03 : l'administrateur renomme, puis la conversation se rouvre au rechargement (ADR 0041, point 1).
  const info = desktop.getByRole('complementary', { name: 'Infos du groupe' })
  await info.getByRole('button', { name: 'Renommer le groupe' }).click()
  const rename = desktop.getByRole('dialog', { name: 'Renommer le groupe' })
  await rename.getByLabel('Nom du groupe').fill('Raquette au fjord')
  await rename.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(desktop.getByRole('heading', { level: 2, name: 'Raquette au fjord' })).toBeVisible()
  await desktop.reload()
  await expect(desktop.getByRole('heading', { level: 2, name: 'Raquette au fjord' })).toBeVisible()

  // CNV-07 : un message avant le départ du membre.
  const groupField = desktop.getByRole('textbox', { name: /Écrire dans/u })
  await groupField.fill('Avant le départ')
  await groupField.press('Enter')
  await expect(desktop.getByRole('log').getByText('Avant le départ')).toBeVisible()

  // GRP-03 : le membre ouvre le groupe sur téléphone, puis le quitte depuis le tiroir.
  await phone.goto('/')
  await phone.getByRole('link', { name: /Raquette au fjord/u }).click()
  await expect(phone.getByRole('log').getByText('Avant le départ')).toBeVisible()
  await phone.getByRole('button', { name: 'Infos du groupe' }).click()
  await phone
    .getByRole('dialog', { name: 'Infos du groupe' })
    .getByRole('button', { name: 'Quitter le groupe' })
    .click()
  await phone.getByRole('alertdialog').getByRole('button', { name: 'Quitter le groupe' }).click()
  await expect(phone.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  // CNV-07, ADR 0056 (décision 9) : Léa écrit après le départ ; l'ancien membre relit seulement l'avant-départ. Elle
  // attend que sa vue et le journal signé aient suivi le départ (GRP-12, ADR 0053 décision 8).
  await desktop.mouse.move(50, 50)
  await expect(info.getByText('Essai Téléphone')).toHaveCount(0)
  await groupField.fill('Après le départ')
  await groupField.press('Enter')
  await expect(desktop.getByRole('log').getByText('Après le départ')).toBeVisible()
  await phone.reload()
  await phone.getByRole('link', { name: /Raquette au fjord/u }).click()
  const leftLog = phone.getByRole('log')
  await expect(leftLog.getByText('Avant le départ')).toBeVisible()
  await expect(leftLog.getByRole('img', { name: 'Signature vérifiée' })).toBeVisible()
  await expect(
    phone.getByText(
      'Vous avez quitté ce groupe. Vous pouvez relire les messages d’avant votre départ.',
    ),
  ).toBeVisible()
  await expect(leftLog.getByText('Après le départ')).toHaveCount(0)
  await expect(phone.getByRole('textbox')).toHaveCount(0)
  await phone.getByRole('button', { name: 'Infos du groupe' }).click()
  await expect(
    phone
      .getByRole('dialog', { name: 'Infos du groupe' })
      .getByRole('button', { name: 'Quitter le groupe' }),
  ).toHaveCount(0)
})

// CDC 16.1 « Membre fantôme » (GRP-13, ADR 0051) : une écriture directe en base, comme le ferait un serveur compromis,
// sans opération signée (support/database).

test('GRP-13, 16.1 « Membre fantôme » : un membre remis en base sans opération signée rend le groupe compromis et bloque l’envoi', async () => {
  // Le parcours précédent laisse Léa seule dans « Raquette au fjord », Essai l'ayant quitté par LEAVE signé.
  await desktop.goto('/')
  await desktop.getByRole('link', { name: 'Raquette au fjord' }).click()
  await expect(desktop).toHaveURL(/\/\?conversation=[0-9a-f-]{36}$/u)
  const group = new URL(desktop.url()).searchParams.get('conversation') ?? ''
  await expect(desktop.getByRole('textbox', { name: /Écrire dans/u })).toBeEnabled()

  sql(
    // Le pointeur suit le dernier message : seule la liste des membres est faussée, pas le compte des non-lus.
    `UPDATE conversation_members SET left_at = NULL, left_seq = NULL,
         last_read_seq = (SELECT coalesce(max(server_seq), 0) FROM messages WHERE conversation_id = :'grp')
       WHERE conversation_id = :'grp' AND user_id = (SELECT id FROM users WHERE username = :'member');
     UPDATE membership_periods SET left_seq = NULL
       WHERE conversation_id = :'grp' AND user_id = (SELECT id FROM users WHERE username = :'member');`,
    { grp: group, member: PHONE_USERNAME },
  )

  await desktop.reload()
  await desktop.getByRole('heading', { level: 2, name: 'Raquette au fjord' }).click()
  await expect(
    desktop.getByRole('alert').filter({ hasText: 'Intégrité du groupe compromise' }),
  ).toBeVisible()
  await expect(
    desktop.getByText(
      'La liste des membres ne correspond pas au journal signé du groupe. L’envoi est bloqué pour protéger vos messages.',
    ),
  ).toBeVisible()
  const field = desktop.getByRole('textbox', { name: /Écrire dans/u })
  await expect(field).toBeDisabled()
  await expect(field).toHaveAttribute(
    'placeholder',
    'Envoi bloqué : intégrité du groupe compromise',
  )
})

test('CNV-04, ADR 0041 : en thème sombre, l’écran Conversations prend les jetons sombres de la maquette', async () => {
  await desktop.emulateMedia({ colorScheme: 'dark' })
  try {
    await desktop.goto('/')
    const title = desktop.getByRole('heading', { level: 1, name: 'Conversations' })
    await expect(title).toBeVisible()
    // tokens.css, thème sombre : --ink #e9eddf, --surface #151a10.
    await expect(title).toHaveCSS('color', 'rgb(233, 237, 223)')
    const surface = await title.evaluate((element) => {
      let node: Element | null = element
      while (node !== null && getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)') {
        node = node.parentElement
      }
      return node === null ? null : getComputedStyle(node).backgroundColor
    })
    expect(surface).toBe('rgb(21, 26, 16)')
    await desktop.getByRole('link', { name: 'Raquette au fjord' }).click()
    await expect(desktop.getByRole('heading', { level: 2, name: 'Raquette au fjord' })).toHaveCSS(
      'color',
      'rgb(233, 237, 223)',
    )
  } finally {
    await desktop.emulateMedia({ colorScheme: 'light' })
  }
})

test('7.5, 7.7, MSG-27, CNV-04, CNV-08, SEC-02 : un message chiffré part, arrive scellé sans recharger, puis se relit', async () => {
  // 16.1 : la XSS stockée reste du texte ; QA-07 : le texte clair ne passe jamais dans une trame.
  const text = 'Bonjour <img src=x onerror=alert(1)>, tout est scellé ?'
  const frames: Frame[] = []
  recordFrames(desktop, frames)
  // Le téléphone attend sur la liste ; son utilisateur vient d'agir (AUTH-52, ADR 0043 point 4).
  await phone.goto('/')
  await expect(phone.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
  await phone.mouse.move(10, 10)

  // 7.5 : l'ordinateur écrit dans la directe ; le champ se vide à l'accusé, et le message revient vérifié (msg.new).
  await desktop.goto('/')
  await desktop.getByRole('link', { name: /Essai Téléphone/u }).click()
  // ADR 0017 : le prénom est isolé (U+2068, U+2069) dans le libellé du champ.
  const field = desktop.getByRole('textbox', { name: /^Écrire à .Essai.…$/u })
  await field.fill(text)
  await field.press('Enter')
  await expect(field).toHaveValue('')
  const own = desktop.getByRole('log')
  await expect(own.getByText(text, { exact: true })).toBeVisible()
  await expect(own.getByRole('img', { name: 'Signature vérifiée' })).toBeVisible()
  expect(frames.some(({ payload }) => payload.includes('msg.send'))).toBe(true)
  expect(
    frames.filter(({ payload }) => payload.includes('Bonjour') || payload.includes('scellé')),
  ).toEqual([])

  // MSG-27, CNV-04 : sans recharger, le téléphone voit l'aperçu et la pastille des non-lus.
  await expect(phone.getByRole('link', { name: 'Conversations, 1 non lu' })).toBeVisible()
  await expect(phone.getByText(text, { exact: true })).toBeVisible()
  // NR-04, ADR 0049 (décision 17) : l'aperçu vérifié accuse DELIVERED ; Léa voit « Distribué » avant toute lecture.
  await expect(own.getByRole('img', { name: 'Distribué' })).toBeVisible()

  // 7.7 : ouvert, le message est déchiffré et scellé ; CNV-08 : le pointeur de lecture avance.
  await phone.getByRole('link', { name: /Léa Tremblay-Roy/u }).click()
  const log = phone.getByRole('log')
  await expect(log.getByText(text, { exact: true })).toBeVisible()
  await expect(log.getByRole('img', { name: 'Signature vérifiée' })).toBeVisible()
  await expect(log.locator('img')).toHaveCount(0)

  // CNV-05 : au rechargement, l'historique se relit ; les non-lus restent à zéro.
  await phone.reload()
  await expect(phone.getByRole('log').getByText(text, { exact: true })).toBeVisible()
  await phone.getByRole('button', { name: 'Retour' }).click()
  await expect(phone.getByRole('link', { name: 'Conversations', exact: true })).toBeVisible()
})

test('NR-04, NR-06, NR-07 : Léa voit « Lu » sur le message lu, puis exporte une preuve que le vérificateur valide', async () => {
  // Le téléphone a ouvert le message au test précédent, après une action : ses accusés DELIVERED et READ sont partis.
  // ADR 0049 (décision 14) : la CEK ne part jamais vers le réseau, ni par une requête ni par une trame WebSocket.
  const bodies: string[] = []
  desktop.on('request', (request) => {
    bodies.push(request.postData() ?? '')
  })
  const frames: Frame[] = []
  recordFrames(desktop, frames)
  await desktop.goto('/')
  await desktop.getByRole('link', { name: /Essai Téléphone/u }).click()
  await desktop.mouse.move(20, 20)
  const log = desktop.getByRole('log')
  await expect(log.getByRole('img', { name: 'Lu' })).toBeVisible()

  // Maquette Signes : le sceau de son message ouvre la carte « Message scellé ».
  const seal = log.getByRole('button', { name: 'Signature vérifiée' }).last()
  await seal.click()
  const card = desktop.getByRole('group', { name: 'Message scellé' })
  await expect(card.getByText('Chiffré de bout en bout')).toBeVisible()
  await expect(card.getByText('Signature vérifiée')).toBeVisible()

  // NR-06 : le fichier se télécharge.
  const [download] = await Promise.all([
    desktop.waitForEvent('download'),
    card.getByRole('button', { name: 'Exporter une preuve' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^seal-preuve-[0-9a-f-]{36}\.json$/u)
  // La preuve porte la CEK et le texte clair : elle vit dans un dossier jetable, effacé à la fin du test.
  const folder = await mkdtemp(path.join(os.tmpdir(), 'seal-preuve-'))
  const file = path.join(folder, download.suggestedFilename())
  try {
    await download.saveAs(file)
    const proof = JSON.parse(await readFile(file, 'utf8')) as { readonly cek: string }
    const sent = [
      ...bodies,
      ...frames.filter(({ direction }) => direction === 'sent').map(({ payload }) => payload),
    ]
    expect(sent.filter((body) => body.includes(proof.cek))).toEqual([])

    // NR-07, KEY-10 : le vérificateur indépendant valide la preuve sous l'empreinte de l'Autorité, prise hors du fichier.
    const authority = await desktop.evaluate(async () => {
      const response = await fetch('/api/v1/pki/ca')
      return (await response.json()) as { readonly fingerprint: string }
    })
    const verifier = fileURLToPath(new URL('../../protocol/tools/verify_proof.py', import.meta.url))
    const output = execFileSync(
      process.env.SEAL_PYTHON ?? 'python3',
      [verifier, file, '--ca-fingerprint', authority.fingerprint],
      { encoding: 'utf8' },
    )
    expect(output).toContain('Preuve valide.')
    expect(output).toContain('Texte : Bonjour <img src=x onerror=alert(1)>, tout est scellé ?')
    expect(output).toMatch(/Accusé READ de /u)
  } finally {
    await download.delete()
    await rm(folder, { recursive: true, force: true })
  }
})

/** Un appareil neuf du téléphone : contexte vide, donc IndexedDB vide (KEY-33). */
async function phoneOnNewDevice(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const page = await newDevice(browser, baseURL)
  await login(page)
  return page
}

async function login(page: Page) {
  await submitCredentials(page)
  await expect(page.getByRole('heading', { name: 'Restaurer vos clés' })).toBeVisible()
}

async function restore(page: Page, key: string) {
  await page.getByLabel('Groupe 1 sur 8').fill(key)
  await page.getByRole('button', { name: 'Restaurer mes clés' }).click()
}

/** Ouvre la directe avec Essai sur l'ordinateur, rechargée : la clé du contact se relit sur le serveur. */
async function openDirect(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: /Essai Téléphone/u }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Essai Téléphone' })).toBeVisible()
}

test('CNV-09, ADR 0056 (décision 7) : Léa voit « Essai écrit » pendant que le téléphone écrit, sans rien envoyer', async () => {
  await desktop.goto('/')
  await desktop.getByRole('link', { name: /Essai Téléphone/u }).click()
  await desktop.mouse.move(30, 30)
  // L'écoute précède le chargement : la socket naît avec la page.
  const recorded: Frame[] = []
  recordFrames(phone, recorded)
  await phone.goto('/')
  await phone.getByRole('link', { name: /Léa Tremblay-Roy/u }).click()

  await phone.getByRole('textbox', { name: /^Écrire à .Léa.…$/u }).pressSequentially('En route')

  // ADR 0017 : le prénom est isolé (U+2068, U+2069) dans le libellé de la bulle.
  await expect(
    desktop.getByRole('log').getByRole('img', { name: /^.Essai. écrit$/u }),
  ).toBeVisible()
  await expect(
    desktop.getByRole('link', { name: /Essai Téléphone/u }).getByText('écrit…'),
  ).toBeVisible()
  // QA-07 : la trame ne porte que la conversation, jamais le texte.
  const frames = recorded
    .filter(({ direction }) => direction === 'sent')
    .map(({ payload }) => payload)
  const typings = frames
    .map((frame) => JSON.parse(frame) as { type: string; payload: Record<string, unknown> })
    .filter((frame) => frame.type === 'typing')
  expect(typings.length).toBeGreaterThan(0)
  expect(typings.every((frame) => Object.keys(frame.payload).join() === 'conversationId')).toBe(
    true,
  )
  expect(frames.filter((frame) => frame.includes('route'))).toEqual([])
  // CNV-09 : la bulle s'efface 6 secondes après la dernière trame.
  await expect(desktop.getByRole('log').getByRole('img', { name: /écrit$/u })).toHaveCount(0, {
    timeout: 12_000,
  })
  await phone.getByRole('textbox', { name: /^Écrire à .Léa.…$/u }).fill('')
})

test('MSG-10, ADR 0056 (décision 8) : hors ligne, le message attend « En attente » sous le bandeau, puis part au retour', async () => {
  await desktop.goto('/')
  await desktop.getByRole('link', { name: /Essai Téléphone/u }).click()
  const field = desktop.getByRole('textbox', { name: /^Écrire à .Essai.…$/u })
  await expect(field).toBeEnabled()

  await desktop.context().setOffline(true)
  await expect(
    desktop.getByText(
      'Hors ligne — vos messages partiront à la reconnexion. Gardez cet onglet ouvert.',
    ),
  ).toBeVisible()
  await field.fill('Écrit sans réseau')
  await field.press('Enter')
  await expect(field).toHaveValue('')
  const log = desktop.getByRole('log')
  await expect(log.getByText('Écrit sans réseau')).toBeVisible()
  await expect(log.getByText('En attente')).toBeVisible()

  await desktop.context().setOffline(false)
  // AUTH-52, ADR 0044 (décision 2) : la connexion tombée ne rouvre qu'après une action.
  await desktop.mouse.move(40, 40)
  await expect(log.getByText('En attente')).toHaveCount(0, { timeout: 20_000 })
  await expect(log.getByText('Écrit sans réseau')).toBeVisible()
  await expect(
    desktop.getByText(
      'Hors ligne — vos messages partiront à la reconnexion. Gardez cet onglet ouvert.',
    ),
  ).toHaveCount(0)
  await phone.goto('/')
  await phone.getByRole('link', { name: /Léa Tremblay-Roy/u }).click()
  await expect(phone.getByRole('log').getByText('Écrit sans réseau')).toBeVisible()
})

/** KEY-53 : l'image du QR de « Mes clés » d'une page, telle qu'un autre appareil la filmerait (PNG en base64). */
async function ownQrImage(page: Page): Promise<string> {
  await page.goto('/parametres?section=securite')
  await page.getByRole('button', { name: 'Afficher le QR de votre clé' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Faire scanner votre clé' })
  // Le SVG affiché, sérialisé : une capture d'écran à densité 1 donnerait des modules de trois pixels, flous.
  const svg = await dialog
    .getByRole('img', { name: 'QR de l’empreinte de votre clé' })
    .evaluate((element) => new XMLSerializer().serializeToString(element))
  await dialog.getByRole('button', { name: 'Fermer' }).last().click()
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * KEY-53 : la caméra de la page filme désormais l'image donnée, comme si on la tenait devant l'objectif. Seul
 * `getUserMedia` est remplacé : le décodage par jsqr, la comparaison et la vérification sont ceux de SEAL.
 */
async function filmQr(page: Page, qr: string) {
  await page.evaluate((source) => {
    const image = new Image()
    image.src = source
    navigator.mediaDevices.getUserMedia = async () => {
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 360
      const context = canvas.getContext('2d')
      const draw = () => {
        if (context !== null) {
          context.fillStyle = '#808080'
          context.fillRect(0, 0, 480, 360)
          context.drawImage(image, 112, 52, 256, 256)
        }
      }
      draw()
      setInterval(draw, 100)
      return canvas.captureStream(10)
    }
  }, qr)
}

test('KEY-53, ADR 0059 : Essai scanne le QR de Léa et vérifie sa clé ; son propre QR ne vérifie rien', async () => {
  const lea = await ownQrImage(desktop)
  const own = await ownQrImage(phone)

  await phone.goto('/')
  await phone.getByRole('link', { name: /Léa Tremblay-Roy/u }).click()
  await phone
    .getByRole('button', { name: /^Clé de .Léa. non vérifiée — comparer les empreintes$/u })
    .click()
  await expect(securityPanel(phone)).toBeVisible()

  // Le QR d'Essai lui-même, valide mais d'un autre compte que Léa : rien n'est vérifié.
  await filmQr(phone, own)
  await securityPanel(phone)
    .getByRole('button', { name: /^Scanner le QR de .Léa.$/u })
    .click()
  const scan = phone.getByRole('dialog', { name: /^Scanner le QR de .Léa.$/u })
  await expect(scan.getByRole('alert')).toContainText(/Ce QR n’est pas celui de .Léa./u)
  await scan.getByRole('button', { name: 'Fermer' }).first().click()
  await expect(scan).toBeHidden()

  // Le QR de Léa : sa clé est vérifiée, comme par « Marquer comme vérifiée ».
  await filmQr(phone, lea)
  await securityPanel(phone)
    .getByRole('button', { name: /^Scanner le QR de .Léa.$/u })
    .click()
  await expect(scan.getByRole('status')).toContainText(/Clé de .Léa. vérifiée/u)
  await scan.getByRole('button', { name: 'Terminé' }).click()
  await expect(
    securityPanel(phone).getByRole('button', { name: 'Marquer comme vérifiée' }),
  ).toBeHidden()
})

test('KEY-52, ADR 0054 (décision 6) : Léa compare l’empreinte d’Essai, écran contre écran, puis marque sa clé vérifiée', async () => {
  const shown = await ownBlocks(phone)
  expect(shown).toMatch(/^([0-9A-F]{4} ){15}[0-9A-F]{4}$/u)

  await openDirect(desktop)
  // ADR 0017 : le prénom est isolé (U+2068, U+2069) dans le libellé de la pastille.
  await desktop
    .getByRole('button', { name: /^Clé de .Essai. non vérifiée — comparer les empreintes$/u })
    .click()
  await expect(securityPanel(desktop)).toBeVisible()
  expect(await theirBlocks(desktop, 'Essai Téléphone')).toBe(shown)

  await securityPanel(desktop).getByRole('button', { name: 'Marquer comme vérifiée' }).click()
  await expect(
    securityPanel(desktop).getByRole('button', { name: 'Marquer comme vérifiée' }),
  ).toBeHidden()
  await expect(
    desktop.getByRole('button', { name: /^Clé de .Essai. vérifiée — comparer les empreintes$/u }),
  ).toBeVisible()
  // KEY-52 : la vérification est propre à l'appareil, et survit au rechargement.
  await openDirect(desktop)
  await expect(
    desktop.getByRole('button', { name: /^Clé de .Essai. vérifiée — comparer les empreintes$/u }),
  ).toBeVisible()
})

test('KEY-35, ADR 0054 (décision 2) : Essai régénère sa clé de récupération ; l’ancienne ne restaure plus rien, la nouvelle si', async ({
  browser,
}, testInfo) => {
  // La connexion de l'inscription a ouvert le mode sudo pour 10 minutes (ADR 0034).
  await phone.goto('/parametres?section=securite')
  // ADR 0054 (décision 18) : fenêtre modale au-dessus de Paramètres ; « Annuler » la ferme sans rien changer.
  await phone.getByRole('button', { name: 'Régénérer…' }).click()
  const modal = phone.getByRole('dialog', { name: 'Votre clé de récupération' })
  await expect(modal).toBeVisible()
  expect(await modal.evaluate((element) => element.matches(':modal'))).toBe(true)
  await modal.getByRole('button', { name: 'Annuler' }).click()
  await expect(modal).toBeHidden()
  await phone.getByRole('button', { name: 'Régénérer…' }).click()
  const regenerated = await confirmRecoveryKey(phone)
  await expect(phone.getByRole('dialog')).toBeHidden()
  expect(regenerated).not.toBe(phoneRecoveryKey)
  const oldKey = phoneRecoveryKey
  phoneRecoveryKey = regenerated

  const device = await phoneOnNewDevice(browser, testInfo.project.use.baseURL)
  try {
    await restore(device, oldKey)
    await expect(device.getByRole('alert')).toHaveText(
      'Cette clé de récupération ne correspond pas à votre coffre.',
    )
    await restore(device, regenerated)
    await expect(device.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
    // KEY-33 : l'identité restaurée est la même ; l'empreinte ne change pas.
    expect(await ownBlocks(device)).toBe(await ownBlocks(phone))
  } finally {
    await device.context().close()
  }
})

test('KEY-42, ADR 0054 (décision 1) : effacer les clés de cet appareil déconnecte, puis la clé de récupération les restaure', async ({
  browser,
}, testInfo) => {
  const device = await phoneOnNewDevice(browser, testInfo.project.use.baseURL)
  try {
    await restore(device, phoneRecoveryKey)
    await expect(device.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()

    await device.goto('/parametres')
    await device
      .getByRole('button', { name: 'Se déconnecter et effacer les clés de cet appareil' })
      .click()
    const confirm = device.getByRole('alertdialog', { name: 'Effacer les clés de cet appareil ?' })
    await expect(
      confirm.getByText(
        'Vos clés seront supprimées de cet appareil. Pour relire vos messages ici, il vous faudra votre clé de récupération.',
      ),
    ).toBeVisible()
    await confirm.getByRole('button', { name: 'Effacer et se déconnecter' }).click()
    await expect(device.getByRole('button', { name: 'Se connecter' })).toBeVisible()

    // Le même appareil, sans clés : la connexion redemande la clé de récupération.
    await login(device)
    await restore(device, phoneRecoveryKey)
    await expect(device.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
  } finally {
    await device.context().close()
  }
})

test('KEY-34, KEY-51, KEY-52 : Essai réinitialise son identité ; chez Léa, l’envoi est refusé jusqu’à la clé vérifiée', async ({
  browser,
}, testInfo) => {
  const device = await phoneOnNewDevice(browser, testInfo.project.use.baseURL)
  try {
    // Les parcours suivants restaurent Essai avec cette nouvelle clé.
    phoneRecoveryKey = await resetIdentity(device)
    await expect(device.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
    const shown = await ownBlocks(device)

    // KEY-51, ADR 0048 (décision 2) : la clé vérifiée a changé ; dans une directe, l'envoi est refusé au départ du
    // message, le texte gardé, tant que Léa n'a ni vérifié ni accepté la nouvelle clé.
    await openDirect(desktop)
    const field = desktop.getByRole('textbox', { name: /^Écrire à .Essai.…$/u })
    const text = 'Est-ce bien toi, Essai ?'
    await field.fill(text)
    await field.press('Enter')
    await expect(
      desktop.getByText(/^La clé de .Essai. a changé : acceptez-la avant d’écrire\.$/u),
    ).toBeVisible()
    await expect(field).toHaveValue(text)
    await desktop
      .getByRole('button', { name: /^Clé de .Essai. modifiée — comparer les empreintes$/u })
      .click()
    await expect(
      securityPanel(desktop)
        .getByRole('alert')
        .getByText(/^La clé de .Essai. a changé$/u),
    ).toBeVisible()
    expect(await theirBlocks(desktop, 'Essai Téléphone')).toBe(shown)

    await securityPanel(desktop).getByRole('button', { name: 'Marquer comme vérifiée' }).click()
    await expect(
      desktop.getByRole('button', { name: /^Clé de .Essai. vérifiée — comparer les empreintes$/u }),
    ).toBeVisible()
    // La clé vérifiée, le message part, chiffré pour la nouvelle clé.
    await field.press('Enter')
    await expect(field).toHaveValue('')
    await expect(desktop.getByRole('log').getByText(text, { exact: true })).toBeVisible()
  } finally {
    await device.context().close()
  }
})

/** Essai sur un appareil neuf, clés restaurées : l'appareil des trois derniers parcours. */
let essai: Page

/** Identifiant et mot de passe d'Essai, puis « Se connecter » ; l'écran suivant dépend du compte. */
async function submitCredentials(page: Page) {
  await signIn(page, `${PHONE_USERNAME}@exemple.ca`, PASSWORD)
}

async function logout(page: Page) {
  await page.goto('/parametres')
  await page.getByRole('button', { name: 'Se déconnecter', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
}

test('AUTH-54 : Essai voit ses sessions et déconnecte les autres ; l’autre appareil revient à la connexion', async ({
  browser,
}, testInfo) => {
  essai = await phoneOnNewDevice(browser, testInfo.project.use.baseURL)
  await restore(essai, phoneRecoveryKey)
  await expect(essai.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
  const other = await phoneOnNewDevice(browser, testInfo.project.use.baseURL)
  try {
    await restore(other, phoneRecoveryKey)
    await expect(other.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()

    await essai.goto('/parametres?section=securite')
    const sessions = essai.getByRole('region', { name: 'Sessions actives' })
    await expect(sessions.getByRole('listitem').nth(1)).toBeVisible()
    await sessions.getByRole('button', { name: 'Déconnecter les autres sessions' }).click()
    await expect(sessions.getByRole('listitem')).toHaveCount(1)

    // AUTH-54 : la session révoquée est refusée à sa prochaine requête.
    await other.reload()
    await expect(other.getByRole('button', { name: 'Se connecter' })).toBeVisible()
  } finally {
    await other.context().close()
  }
})

test('AUTH-24, AUTH-40, AUTH-43 : Essai active le TOTP, puis se reconnecte avec le code, puis avec un code de secours', async () => {
  await essai.goto('/parametres?section=securite')
  await essai
    .getByRole('region', { name: 'Double authentification (TOTP)' })
    .getByRole('button', { name: 'Activer' })
    .click()
  const setup = essai.getByRole('dialog', { name: 'Activer la double authentification' })
  // AUTH-40, Dialogue-2FA : code QR reçu, le focus est sur la première case ; modules en #1B1F14 sous la CSP stricte.
  await expect(setup.getByLabel('Chiffre 1 sur 6', { exact: true })).toBeFocused()
  const modules = setup
    .getByRole('img', { name: 'Code QR de configuration' })
    .locator('path')
    .last()
  await expect(modules).toHaveCSS('fill', 'rgb(27, 31, 20)')
  const label = await setup.getByLabel(/^Clé de configuration /u).getAttribute('aria-label')
  const secret = (label ?? '').replace('Clé de configuration ', '').replaceAll(' ', '')
  expect(secret).toMatch(/^[A-Z2-7]{32}$/u)
  const step = totpStep()
  await setup.getByLabel('Chiffre 1 sur 6', { exact: true }).fill(totpCode(secret, step))
  await setup.getByRole('button', { name: 'Vérifier et activer' }).click()
  const codes = essai.getByRole('dialog', { name: 'Codes de secours' })
  await expect(codes.getByText('Double authentification activée.')).toBeVisible()
  const recovery = (await codes.getByRole('listitem').allTextContents()).map((text) =>
    text.slice(2).trim(),
  )
  expect(recovery).toHaveLength(10)
  expect(recovery[0]).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/u)
  await codes.getByRole('button', { name: 'J’ai enregistré mes codes' }).click()

  // AUTH-24 : après le mot de passe, Verification-2FA ; le pas suivant, jamais celui de l'activation (AUTH-42).
  await logout(essai)
  await submitCredentials(essai)
  await expect(
    essai.getByRole('heading', { level: 1, name: 'Double authentification' }),
  ).toBeVisible()
  await essai
    .getByLabel('Code d’authentification — 1/6', { exact: true })
    .fill(totpCode(secret, step + 1))
  await essai.getByRole('button', { name: 'Vérifier' }).click()
  await expect(essai.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()

  // AUTH-43 : un code de secours remplace l'application.
  await logout(essai)
  await submitCredentials(essai)
  await essai.getByRole('button', { name: 'Utiliser un code de secours' }).click()
  await essai.getByLabel('Code de secours', { exact: true }).fill(recovery[0] ?? '')
  await essai.getByRole('button', { name: 'Vérifier' }).click()
  await expect(essai.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
})

/** Clique, puis attend la fin de l'enregistrement remplacé par PUT (ACC-05, ACC-06, ADR 0056 décision 3). */
async function saveBy(page: Page, path: string, click: () => Promise<void>): Promise<void> {
  const saved = page.waitForResponse(
    (response) => response.url().endsWith(path) && response.request().method() === 'PUT',
  )
  await click()
  expect((await saved).status()).toBe(200)
}

test('ACC-05, ACC-06, ADR 0056 (décision 3) : le thème sombre et « Personne » survivent au rechargement', async () => {
  await desktop.goto('/parametres?section=preferences')
  await saveBy(desktop, '/api/v1/account/preferences', () =>
    desktop.getByRole('radio', { name: 'Sombre' }).click(),
  )
  await desktop.goto('/parametres?section=confidentialite')
  await saveBy(desktop, '/api/v1/account/privacy', () =>
    desktop.getByRole('radio', { name: 'Personne' }).click(),
  )

  await desktop.reload()

  await expect(desktop.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(desktop.getByRole('radio', { name: 'Personne' })).toBeChecked()
  // Retour aux valeurs par défaut pour les parcours suivants.
  await saveBy(desktop, '/api/v1/account/privacy', () =>
    desktop.getByRole('radio', { name: 'Tout le monde' }).click(),
  )
  await desktop.goto('/parametres?section=preferences')
  await saveBy(desktop, '/api/v1/account/preferences', () =>
    desktop.getByRole('radio', { name: 'Système' }).click(),
  )
})

test('ACC-05, ADR 0056 (décision 10) : « Verrouiller maintenant », puis un rechargement, laisse SEAL verrouillé', async () => {
  await desktop.goto('/parametres?section=securite')
  await desktop.getByRole('button', { name: 'Verrouiller maintenant' }).click()
  const dialog = desktop.getByRole('dialog', { name: 'Confirmez votre identité' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('SEAL est verrouillé.')).toBeVisible()

  await desktop.reload()

  await expect(dialog).toBeVisible()
  await expect(desktop.getByRole('navigation', { name: 'Navigation principale' })).toHaveCount(0)
  await desktop.keyboard.press('Escape')
  await expect(
    desktop.getByRole('heading', { level: 1, name: 'SEAL est verrouillé' }),
  ).toBeVisible()
  await expect(desktop.getByRole('button', { name: 'Déverrouiller' })).toBeFocused()
  // La ré-authentification exige un facteur de plus de 10 minutes (voir l'en-tête) : la limite assumée de la
  // décision 10, une main sur le navigateur, lève ici le verrou pour les parcours suivants.
  await desktop.evaluate(() => {
    globalThis.sessionStorage.clear()
  })
  await desktop.reload()
  await expect(desktop.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
})

test('FRD-12, ADR 0056 (décision 6) : Léa bloque Essai ; l’invitation d’Essai est refusée ; débloquer ne rend pas l’amitié', async () => {
  const username = await desktop.evaluate(async () => {
    const response = await fetch('/api/v1/auth/me')
    return ((await response.json()) as { readonly username: string }).username
  })

  await desktop.goto('/amis')
  await desktop.getByRole('button', { name: 'Plus d’actions — Essai Téléphone' }).click()
  await desktop.getByRole('menuitem', { name: 'Bloquer' }).click()
  await desktop
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Bloquer', exact: true })
    .click()
  await expect(desktop.getByRole('heading', { name: 'Pas encore d’amis' })).toBeVisible()

  // FRD-03 : Essai ne peut plus inviter Léa, et la réponse ne lui apprend pas qu'il est bloqué.
  await essai.goto('/amis')
  const aside = essai.getByRole('complementary', { name: 'Ajouter un ami' })
  await aside.getByLabel('Identifiant').fill(username)
  await aside.getByRole('button', { name: 'Envoyer l’invitation' }).click()
  await expect(aside.getByRole('alert')).toContainText('Impossible d’inviter cet utilisateur')

  // Léa le retrouve dans « Utilisateurs bloqués » et le débloque : l'amitié ne revient pas.
  await desktop.goto('/parametres?section=confidentialite')
  const blocked = desktop.getByRole('region', { name: 'Utilisateurs bloqués' })
  await expect(blocked.getByText(`@${PHONE_USERNAME}`)).toBeVisible()
  await blocked.getByRole('button', { name: `Débloquer @${PHONE_USERNAME}` }).click()
  await expect(blocked.getByText('Aucun utilisateur bloqué.')).toBeVisible()
  await desktop.goto('/amis')
  await expect(desktop.getByRole('heading', { name: 'Pas encore d’amis' })).toBeVisible()

  // L'amitié est refaite par une invitation, pour le parcours suivant.
  await befriend(desktop, 'Léa Tremblay-Roy', essai, PHONE_USERNAME)
})

test('ACC-07, ADR 0055 (décision 10) : Essai, membre d’un groupe, supprime son compte ; Léa ne le voit plus', async () => {
  // Le « Membre fantôme » (GRP-13) a remis Essai en base dans « Raquette au fjord », sans opération signée : son
  // départ signé y est impossible, le journal ne le comptant pas, et le serveur refuserait la suppression (409). Le
  // serveur honnête est d'abord rétabli, comme avant l'attaque simulée.
  sql(
    `UPDATE conversation_members SET left_at = now(), left_seq = joined_seq
       WHERE left_at IS NULL AND user_id = (SELECT id FROM users WHERE username = :'member')
         AND conversation_id IN (SELECT id FROM conversations WHERE type = 'GROUP');
     UPDATE membership_periods SET left_seq = joined_seq
       WHERE left_seq IS NULL AND user_id = (SELECT id FROM users WHERE username = :'member')
         AND conversation_id IN (SELECT id FROM conversations WHERE type = 'GROUP');`,
    { member: PHONE_USERNAME },
  )

  // Léa crée un groupe avec Essai : la suppression devra d'abord le quitter, par un LEAVE signé.
  await createGroup(desktop, 'Groupe d’adieu', [
    { search: 'essai', displayName: 'Essai Téléphone' },
  ])

  await essai.goto('/parametres?section=zone-dangereuse')
  await essai.getByRole('button', { name: 'Supprimer le compte…' }).click()
  const confirm = essai.getByRole('alertdialog', {
    name: 'Supprimer définitivement votre compte ?',
  })
  const submit = confirm.getByRole('button', { name: 'Supprimer définitivement' })
  await confirm.getByLabel(/^Pour confirmer, saisissez votre identifiant/u).fill(PHONE_USERNAME)
  await confirm.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
  await submit.click()
  await expect(essai).toHaveURL(/\/connexion$/u)
  // ACC-07, KEY-42 : rien des clés ne reste sur l'appareil ; la base est supprimée, ou rouverte vide.
  const leftovers = await essai.evaluate(async () => {
    const names = (await indexedDB.databases()).map((database) => database.name)
    if (!names.includes('seal')) {
      return 0
    }
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('seal')
      request.onsuccess = () => {
        resolve(request.result)
      }
      request.onerror = () => {
        reject(request.error ?? new Error('ouverture impossible'))
      }
    })
    let count = 0
    for (const store of Array.from(database.objectStoreNames)) {
      count += await new Promise<number>((resolve, reject) => {
        const request = database.transaction(store).objectStore(store).count()
        request.onsuccess = () => {
          resolve(request.result)
        }
        request.onerror = () => {
          reject(request.error ?? new Error('lecture impossible'))
        }
      })
    }
    database.close()
    return count
  })
  expect(leftovers).toBe(0)
  await essai.context().close()

  // Le groupe reste à Léa seule ; la directe avec Essai quitte sa liste (ADR 0055, décision 10).
  await desktop.goto('/')
  await expect(desktop.getByRole('link', { name: /Groupe d’adieu/u })).toBeVisible()
  await expect(desktop.getByRole('link', { name: /Essai Téléphone/u })).toHaveCount(0)
  await desktop.getByRole('link', { name: /Groupe d’adieu/u }).click()
  const info = desktop.getByRole('complementary', { name: 'Infos du groupe' })
  await expect(info.getByText('Essai Téléphone')).toHaveCount(0)
})
