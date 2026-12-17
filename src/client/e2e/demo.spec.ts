import type { Browser, Page } from '@playwright/test'
import { confirmRecoveryKey, registerAccount } from './support/account'
import { expect, test } from './support/csp'
import { sql } from './support/database'

// QA-06, QA-07, SEC-24, CDC 16.1 (ADR 0057, décisions 6 et 14) : la démonstration de l'oral, avec Alice, Bob et
// Carole, chacun dans son navigateur. Étiquetée @demo : elle crée trois comptes et la suite par défaut en crée déjà
// cinq, pour une limite de 5 inscriptions par heure et par IP (SEC-10). Elle se lance donc à part, après
// `docker compose restart app`, par `npm run e2e:demo` ; aucune limite n'est affaiblie.
test.describe.configure({ mode: 'serial' })

const RUN = Date.now().toString(36)
const PASSWORD = 'phoque-scelle-banquise'

interface Person {
  readonly first: string
  readonly displayName: string
  readonly username: string
  readonly email: string
}

function person(first: string, last: string): Person {
  const username = `${first.toLowerCase()}.${RUN}`
  return { first, displayName: `${first} ${last}`, username, email: `${username}@exemple.ca` }
}

const ALICE = person('Alice', 'Martin')
const BOB = person('Bob', 'Gagnon')
const CAROLE = person('Carole', 'Roy')

// Chaque texte a un mot qui ne figure dans aucun nom, identifiant ou nom de groupe : on le cherche dans la base et dans
// les trames (les identifiants, eux, portent RUN et circulent en clair).
const DIRECT = 'Rendez-vous au phare à midi'
const REPLY = 'Entendu, j’apporte le thermos'
const GROUP = 'Qui vient voir les aurores samedi ?'
const AFTER_KEY_CHANGE = 'Est-ce bien toi, Bob ? Dis-moi le mot de passe du chalet.'
const SECRET_WORDS = ['phare', 'thermos', 'aurores', 'chalet']

let alice: Page
let bob: Page
let carole: Page
/** QA-07 : chaque trame WebSocket envoyée ou reçue par l'un des trois, sur tous ses appareils. */
const frames: string[] = []
/** SEC-24 : chaque requête et chaque WebSocket ouverts par les pages de la démonstration. */
const urls: string[] = []

async function open(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext(baseURL === undefined ? {} : { baseURL })
  const page = await context.newPage()
  page.on('request', (request) => urls.push(request.url()))
  page.on('websocket', (socket) => {
    urls.push(socket.url())
    const record = (frame: { payload: string | Buffer }) => {
      frames.push(typeof frame.payload === 'string' ? frame.payload : frame.payload.toString())
    }
    socket.on('framesent', record)
    socket.on('framereceived', record)
  })
  return page
}

/** Une conversation de la liste ; l'utilisateur vient d'agir (AUTH-52, ADR 0043 point 4). */
async function openConversation(page: Page, name: RegExp) {
  await page.goto('/')
  await page.mouse.move(10, 10)
  await page.getByRole('link', { name }).click()
}

async function send(page: Page, field: RegExp, text: string) {
  const input = page.getByRole('textbox', { name: field })
  await input.fill(text)
  await input.press('Enter')
  await expect(input).toHaveValue('')
}

/** 7.7 : le message est affiché, scellé (signature vérifiée). */
async function expectSealed(page: Page, text: string) {
  const log = page.getByRole('log')
  await expect(log.getByText(text, { exact: true })).toBeVisible()
  await expect(log.getByRole('img', { name: 'Signature vérifiée' }).first()).toBeVisible()
}

/** Une ligne par valeur rendue par psql ; l'identifiant vient de ce fichier, jamais d'une saisie. */
function count(statement: string): number {
  return Number(sql(statement))
}

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL
  alice = await open(browser, baseURL)
  bob = await open(browser, baseURL)
  carole = await open(browser, baseURL)
})

test.afterAll(async () => {
  for (const page of [alice, bob, carole]) {
    await page.context().close()
  }
})

test('QA-06, AUTH-10, AUTH-14, KEY-02 @demo : Alice, Bob et Carole s’inscrivent, chacun dans son navigateur', async ({
  request,
}) => {
  for (const [page, who] of [
    [alice, ALICE],
    [bob, BOB],
    [carole, CAROLE],
  ] as const) {
    await registerAccount(page, request, {
      email: who.email,
      displayName: who.displayName,
      password: PASSWORD,
    })
  }
})

test('QA-06, FRD-01, FRD-04 @demo : Alice invite Bob et Carole, qui acceptent', async () => {
  await alice.goto('/amis')
  for (const who of [BOB, CAROLE]) {
    await alice.getByLabel('Identifiant').fill(who.username)
    await alice.getByRole('button', { name: 'Envoyer l’invitation' }).click()
    await expect(alice.getByRole('status')).toContainText(`Invitation envoyée à @${who.username}.`)
  }
  for (const page of [bob, carole]) {
    await page.goto('/amis?onglet=invitations')
    await page.getByRole('button', { name: `Accepter — ${ALICE.displayName}` }).click()
    await expect(page.getByText('Aucune invitation reçue.')).toBeVisible()
  }
})

test('QA-06, QA-07, 7.7 @demo : Alice et Bob s’écrivent en direct, chaque message arrive scellé', async () => {
  // CNV-01 : la directe s'ouvre depuis Amis ; ADR 0017 : le nom est isolé (U+2068, U+2069).
  await alice.goto('/amis')
  await alice
    .getByRole('button', { name: new RegExp(`^Envoyer un message — .${BOB.displayName}.$`, 'u') })
    .click()
  await send(alice, /^Écrire à .Bob.…$/u, DIRECT)
  await expectSealed(alice, DIRECT)

  await openConversation(bob, new RegExp(ALICE.displayName, 'u'))
  await expectSealed(bob, DIRECT)
  await send(bob, /^Écrire à .Alice.…$/u, REPLY)
  await expectSealed(bob, REPLY)
  await expectSealed(alice, REPLY)
})

test('16.1 Écoute réseau @demo : la table messages ne contient que du chiffré', () => {
  // TLS 1.3 seul sur le réseau : étape « TLS 1.3 seul » de la CI (TRN-01). Ici, la seconde moitié : la base.
  expect(
    count(
      `SELECT count(*) FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE u.username IN ('${ALICE.username}', '${BOB.username}')`,
    ),
  ).toBe(2)
  for (const word of SECRET_WORDS) {
    expect(
      count(`SELECT count(*) FROM messages WHERE envelope::text ILIKE '%${word}%'`),
      word,
    ).toBe(0)
  }
})

test('QA-06, GRP-01, CNV-03 @demo : Alice crée un groupe à trois ; Bob et Carole lisent son message scellé', async () => {
  await alice.goto('/')
  await alice.getByRole('button', { name: 'Nouvelle conversation' }).first().click()
  const dialog = alice.getByRole('dialog', { name: 'Nouvelle conversation' })
  await dialog.getByRole('radio', { name: 'Groupe' }).click()
  await dialog.getByLabel('Nom du groupe').fill('Raquette à trois')
  for (const who of [BOB, CAROLE]) {
    await dialog.getByRole('combobox', { name: 'Membres' }).fill(who.first.toLowerCase())
    await dialog.getByRole('option', { name: new RegExp(who.displayName, 'u') }).click()
  }
  await dialog.getByRole('button', { name: 'Créer le groupe (3)' }).click()
  await expect(alice.getByRole('heading', { level: 2, name: 'Raquette à trois' })).toBeVisible()
  await send(alice, /Écrire dans/u, GROUP)
  await expectSealed(alice, GROUP)

  for (const page of [bob, carole]) {
    await openConversation(page, /Raquette à trois/u)
    await expectSealed(page, GROUP)
  }
})

test('16.1 Altération en base @demo : un octet du chiffré modifié masque le message chez Bob', async () => {
  // Le premier caractère base64url du chiffré du message direct d'Alice devient le suivant de l'alphabet.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  sql(`UPDATE messages SET envelope = jsonb_set(envelope, '{ciphertext}', to_jsonb(
         translate(left(envelope->>'ciphertext', 1), '${alphabet}', '${alphabet.slice(1)}${alphabet[0] ?? ''}')
         || substr(envelope->>'ciphertext', 2)))
       WHERE id = (SELECT m.id FROM messages m JOIN users u ON u.id = m.sender_id
                   WHERE u.username = '${ALICE.username}' ORDER BY m.server_received_at LIMIT 1)`)

  await openConversation(bob, new RegExp(ALICE.displayName, 'u'))
  const log = bob.getByRole('log')
  await expect(log.getByText('Message altéré — contenu masqué')).toBeVisible()
  await expect(log.getByText(DIRECT)).toHaveCount(0)
  // Le reste de la conversation n'est pas touché.
  await expectSealed(bob, REPLY)
})

test('16.1 Substitution de clé par le serveur @demo : un certificat modifié en base est refusé partout', async () => {
  // La clé d'identité de Bob, dans son certificat, devient celle de Carole ; la signature de l'Autorité ne suit pas.
  const bobCertificate = `user_id = (SELECT id FROM users WHERE username = '${BOB.username}') AND revoked_at IS NULL`
  const caroleKey = `(SELECT ik_public FROM identity_certificates
                      WHERE user_id = (SELECT id FROM users WHERE username = '${CAROLE.username}')
                        AND revoked_at IS NULL)`
  sql(`UPDATE identity_certificates
       SET cert_bytes = overlay(cert_bytes PLACING ${caroleKey} FROM position(ik_public IN cert_bytes) FOR 32)
       WHERE ${bobCertificate}`)
  try {
    // Chez Alice : le message de Bob n'est plus affiché, et rien ne part vers une clé invérifiable.
    await openConversation(alice, new RegExp(BOB.displayName, 'u'))
    const log = alice.getByRole('log')
    await expect(log.getByText('Signature invalide — contenu masqué')).toBeVisible()
    await expect(log.getByText(REPLY)).toHaveCount(0)
    const field = alice.getByRole('textbox', { name: /^Écrire à .Bob.…$/u })
    await field.fill(AFTER_KEY_CHANGE)
    await field.press('Enter')
    await expect(
      alice.getByText('Clé indisponible : un membre n’a pas de clé utilisable pour l’instant.'),
    ).toBeVisible()
    await expect(field).toHaveValue(AFTER_KEY_CHANGE)
    await field.fill('')

    // Chez Bob : le serveur présente une autre clé que la sienne, SEAL se bloque.
    await bob.reload()
    await expect(bob.getByRole('heading', { name: 'Identité SEAL modifiée' })).toBeVisible()
  } finally {
    sql(`UPDATE identity_certificates
         SET cert_bytes = overlay(cert_bytes PLACING ik_public FROM position(${caroleKey} IN cert_bytes) FOR 32)
         WHERE ${bobCertificate}`)
  }
})

function securityPanel(page: Page) {
  const name = 'Sécurité de la conversation'
  return page.getByRole('complementary', { name }).or(page.getByRole('dialog', { name }))
}

test('QA-06, KEY-52, KEY-34, KEY-51 @demo : Alice vérifie la clé de Bob ; Bob en change ; l’envoi attend sa nouvelle vérification', async ({
  browser,
}, testInfo) => {
  // KEY-52 : Alice compare l'empreinte de Bob (à l'oral, écran contre écran), puis marque sa clé vérifiée.
  await openConversation(alice, new RegExp(BOB.displayName, 'u'))
  await alice
    .getByRole('button', { name: /^Clé de .Bob. non vérifiée — comparer les empreintes$/u })
    .click()
  await securityPanel(alice).getByRole('button', { name: 'Marquer comme vérifiée' }).click()
  await expect(
    alice.getByRole('button', { name: /^Clé de .Bob. vérifiée — comparer les empreintes$/u }),
  ).toBeVisible()

  // Bob, sur un nouvel appareil, sans sa clé de récupération : il réinitialise son identité.
  const device = await open(browser, testInfo.project.use.baseURL)
  try {
    await device.goto('/connexion')
    await device.getByLabel('Identifiant ou courriel').fill(BOB.email)
    await device.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
    await device.getByRole('button', { name: 'Se connecter' }).click()
    await expect(
      device.getByRole('heading', { name: 'Clé de récupération perdue ?' }),
    ).toBeVisible()
    await device.getByRole('button', { name: 'Réinitialiser mon identité…' }).click()
    await device
      .getByRole('alertdialog', { name: 'Réinitialiser votre identité ?' })
      .getByRole('button', { name: 'Réinitialiser', exact: true })
      .click()
    await confirmRecoveryKey(device)
    await expect(device.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()

    // KEY-51 : le contact était vérifié ; l'envoi est refusé, le texte gardé, jusqu'à une nouvelle vérification.
    await openConversation(alice, new RegExp(BOB.displayName, 'u'))
    const field = alice.getByRole('textbox', { name: /^Écrire à .Bob.…$/u })
    await field.fill(AFTER_KEY_CHANGE)
    await field.press('Enter')
    await expect(
      alice.getByText(/^La clé de .Bob. a changé : acceptez-la avant d’écrire\.$/u),
    ).toBeVisible()
    await expect(field).toHaveValue(AFTER_KEY_CHANGE)

    await alice
      .getByRole('button', { name: /^Clé de .Bob. modifiée — comparer les empreintes$/u })
      .click()
    await expect(
      securityPanel(alice)
        .getByRole('alert')
        .getByText(/^La clé de .Bob. a changé$/u),
    ).toBeVisible()
    await securityPanel(alice).getByRole('button', { name: 'Marquer comme vérifiée' }).click()
    await field.press('Enter')
    await expect(field).toHaveValue('')
    await expectSealed(alice, AFTER_KEY_CHANGE)
    await openConversation(device, new RegExp(ALICE.displayName, 'u'))
    await expectSealed(device, AFTER_KEY_CHANGE)
  } finally {
    await device.context().close()
  }
})

test('QA-07, SEC-24 @demo : aucun texte en clair dans les trames, aucune requête hors de l’origine de SEAL', ({
  baseURL,
}) => {
  expect(frames.some((frame) => frame.includes('msg.send'))).toBe(true)
  for (const word of SECRET_WORDS) {
    expect(
      frames.filter((frame) => frame.toLowerCase().includes(word)),
      word,
    ).toEqual([])
  }
  const origin = new URL(baseURL ?? 'https://localhost:8443')
  const foreign = urls.filter((url) => {
    const target = new URL(url)
    return target.host !== origin.host
  })
  expect(urls.length).toBeGreaterThan(0)
  expect(foreign).toEqual([])
})
