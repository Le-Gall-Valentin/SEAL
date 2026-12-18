import type { Browser, Page } from '@playwright/test'
import { registerAccount } from './support/account'
import {
  befriend,
  createGroup,
  type Frame,
  recordFrames,
  securityPanel,
} from './support/conversation'
import { expect, test } from './support/csp'
import { sql, sqlCount } from './support/database'
import { newDevice, ownBlocks, resetIdentity, signIn, theirBlocks } from './support/identity'

// QA-06, QA-07, SEC-24, CDC 16.1 (ADR 0057, décisions 6, 14 et 15) : la démonstration de l'oral, avec Alice, Bob et
// Carole, chacun dans son navigateur, dans l'ordre du scénario du README. Étiquetée @demo : elle crée trois comptes et
// la suite par défaut en crée déjà cinq, pour une limite de 5 inscriptions par heure et par IP (SEC-10). Elle se lance
// donc à part, après `docker compose restart app`, par `npm run e2e:demo` ; aucune limite n'est affaiblie. Pour la
// même raison, elle ne se relance jamais d'elle-même : une reprise réinscrirait trois comptes et finirait en 429, en
// masquant l'erreur d'origine.
test.describe.configure({ mode: 'serial', retries: 0 })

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

// Chaque texte a un mot qui ne figure dans aucun nom, identifiant ou nom de groupe : on le cherche, casse comprise,
// dans la base et dans les trames (les identifiants, eux, portent RUN et circulent en clair).
const DIRECT = 'Rendez-vous au phare à midi'
const REPLY = 'Entendu, j’apporte le thermos'
const GROUP = 'Qui vient voir les aurores samedi ?'
const AFTER_KEY_CHANGE = 'Est-ce bien toi, Bob ? Dis-moi le mot de passe du chalet.'
const SECRET_WORDS = ['phare', 'thermos', 'aurores', 'chalet']

let alice: Page
let bob: Page
let carole: Page
/** QA-07 : chaque trame WebSocket envoyée ou reçue par l'un des trois, sur tous ses appareils. */
const frames: Frame[] = []
/** KEY-51, 16.1 : les trames d'Alice seule, pour prouver qu'un envoi refusé ne part pas. */
const aliceFrames: Frame[] = []
/** SEC-24 : chaque requête et chaque WebSocket ouverts par les pages de la démonstration. */
const urls: string[] = []

async function open(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const page = await newDevice(browser, baseURL)
  page.on('request', (request) => urls.push(request.url()))
  page.on('websocket', (socket) => urls.push(socket.url()))
  recordFrames(page, frames)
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

/** 7.7 : le message est affiché, et c'est sa bulle qui porte le sceau « Signature vérifiée ». */
async function expectSealed(page: Page, text: string) {
  const body = page.getByRole('log').getByText(text, { exact: true })
  await expect(body).toBeVisible()
  // Le corps et la ligne du sceau sont frères dans la bulle (MessageEntry, BubbleShell).
  await expect(body.locator('..').getByRole('img', { name: 'Signature vérifiée' })).toBeVisible()
}

/** Les messages enregistrés pour les comptes de cette exécution. */
const RUN_MESSAGES = `messages m JOIN users u ON u.id = m.sender_id WHERE u.username IN (:'alice', :'bob', :'carole')`
const RUN_USERS = { alice: ALICE.username, bob: BOB.username, carole: CAROLE.username }

function messagesFrom(who: Person): number {
  return sqlCount(
    `SELECT count(*) FROM messages m JOIN users u ON u.id = m.sender_id WHERE u.username = :'who'`,
    { who: who.username },
  )
}

/** Trames `msg.send` parties du navigateur d'Alice. */
function aliceSends(): number {
  return aliceFrames.filter(
    ({ direction, payload }) => direction === 'sent' && payload.includes('"msg.send"'),
  ).length
}

/**
 * KEY-51, 16.1 : Alice tente d'écrire ; l'envoi est refusé avec `refusal`, le texte reste dans le champ, et rien ne
 * part : ni trame `msg.send`, ni message en base.
 */
async function expectSendRefused(refusal: RegExp | string) {
  const field = alice.getByRole('textbox', { name: /^Écrire à .Bob.…$/u })
  const sendsBefore = aliceSends()
  const storedBefore = messagesFrom(ALICE)
  await field.fill(AFTER_KEY_CHANGE)
  await field.press('Enter')
  await expect(alice.getByText(refusal)).toBeVisible()
  await expect(field).toHaveValue(AFTER_KEY_CHANGE)
  expect(aliceSends()).toBe(sendsBefore)
  expect(messagesFrom(ALICE)).toBe(storedBefore)
  return field
}

test.beforeAll(async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL
  alice = await open(browser, baseURL)
  recordFrames(alice, aliceFrames)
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
  // Trois inscriptions, chacune avec son courriel lu dans Mailpit et sa clé de récupération confirmée.
  test.slow()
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
  await befriend(alice, ALICE.displayName, bob, BOB.username)
  await befriend(alice, ALICE.displayName, carole, CAROLE.username)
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

test('QA-06, GRP-01, CNV-03 @demo : Alice crée un groupe à trois ; Bob et Carole lisent son message scellé', async () => {
  await createGroup(alice, 'Raquette à trois', [
    { search: BOB.first.toLowerCase(), displayName: BOB.displayName },
    { search: CAROLE.first.toLowerCase(), displayName: CAROLE.displayName },
  ])
  await send(alice, /Écrire dans/u, GROUP)
  await expectSealed(alice, GROUP)

  for (const page of [bob, carole]) {
    await openConversation(page, /Raquette à trois/u)
    await expectSealed(page, GROUP)
  }
})

test('16.1 Altération en base @demo : un octet du chiffré modifié masque le message chez Bob', async () => {
  // Le premier caractère base64url du chiffré du message direct d'Alice devient le suivant de l'alphabet : un octet
  // change, rien d'autre.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  sql(
    `UPDATE messages SET envelope = jsonb_set(envelope, '{ciphertext}', to_jsonb(
       translate(left(envelope->>'ciphertext', 1), :'alphabet', :'shifted') || substr(envelope->>'ciphertext', 2)))
     WHERE id = (SELECT m.id FROM messages m JOIN users u ON u.id = m.sender_id
                 WHERE u.username = :'alice' ORDER BY m.server_received_at LIMIT 1)`,
    { alphabet, shifted: `${alphabet.slice(1)}${alphabet[0] ?? ''}`, alice: ALICE.username },
  )

  await openConversation(bob, new RegExp(ALICE.displayName, 'u'))
  const log = bob.getByRole('log')
  await expect(log.getByText('Message altéré — contenu masqué')).toBeVisible()
  await expect(log.getByText(DIRECT)).toHaveCount(0)
  // Le reste de la conversation n'est pas touché.
  await expectSealed(bob, REPLY)
})

test('16.1 Certificat falsifié @demo : un octet de la signature de l’Autorité modifié, la clé intacte, le certificat est refusé', async () => {
  // La clé de Bob reste la sienne : seul le contrôle de la signature de l'Autorité peut refuser ce certificat. Sans
  // lui, la réponse de Bob se vérifierait sous sa vraie clé et resterait affichée.
  const bobCertificate = `user_id = (SELECT id FROM users WHERE username = :'bob') AND revoked_at IS NULL`
  const flip = `UPDATE identity_certificates SET signature = set_byte(signature, 0, get_byte(signature, 0) # 1)
                WHERE ${bobCertificate}`
  sql(flip, { bob: BOB.username })
  try {
    await openConversation(alice, new RegExp(BOB.displayName, 'u'))
    const log = alice.getByRole('log')
    await expect(log.getByText('Signature invalide — contenu masqué')).toBeVisible()
    await expect(log.getByText(REPLY)).toHaveCount(0)
    const field = await expectSendRefused(
      'Clé indisponible : un membre n’a pas de clé utilisable pour l’instant.',
    )
    await field.fill('')
  } finally {
    sql(flip, { bob: BOB.username })
  }
})

test('16.1 Substitution de clé par le serveur @demo : la clé de Carole dans le certificat de Bob est refusée partout', async () => {
  // La clé d'identité de Bob, dans son certificat, devient celle de Carole ; la signature de l'Autorité ne suit pas.
  const bobCertificate = `user_id = (SELECT id FROM users WHERE username = :'bob') AND revoked_at IS NULL`
  const caroleKey = `(SELECT ik_public FROM identity_certificates
                      WHERE user_id = (SELECT id FROM users WHERE username = :'carole') AND revoked_at IS NULL)`
  const users = { bob: BOB.username, carole: CAROLE.username }
  sql(
    `UPDATE identity_certificates
     SET cert_bytes = overlay(cert_bytes PLACING ${caroleKey} FROM position(ik_public IN cert_bytes) FOR 32)
     WHERE ${bobCertificate}`,
    users,
  )
  try {
    // Chez Alice : le message de Bob n'est plus affiché, et rien ne part vers une clé invérifiable.
    await openConversation(alice, new RegExp(BOB.displayName, 'u'))
    const log = alice.getByRole('log')
    await expect(log.getByText('Signature invalide — contenu masqué')).toBeVisible()
    await expect(log.getByText(REPLY)).toHaveCount(0)
    const field = await expectSendRefused(
      'Clé indisponible : un membre n’a pas de clé utilisable pour l’instant.',
    )
    await field.fill('')

    // Chez Bob : le serveur présente une autre clé que la sienne, SEAL se bloque.
    await bob.reload()
    await expect(bob.getByRole('heading', { name: 'Identité SEAL modifiée' })).toBeVisible()
    // ADR 0061 (décision 11) : une substitution n'est pas une réinitialisation ; aucun effacement n'est offert.
    await expect(bob.getByText(/Par sécurité, SEAL est bloqué/)).toBeVisible()
    await expect(
      bob.getByRole('button', { name: 'Se déconnecter et effacer les clés de cet appareil' }),
    ).toHaveCount(0)
  } finally {
    sql(
      `UPDATE identity_certificates
       SET cert_bytes = overlay(cert_bytes PLACING ik_public FROM position(${caroleKey} IN cert_bytes) FOR 32)
       WHERE ${bobCertificate}`,
      users,
    )
  }
})

test('16.1 Certificat émis hors du journal @demo : la ligne du certificat de Bob retirée du journal de transparence, SEAL se bloque chez lui', async () => {
  // KEY-15, ADR 0059 (décision 9) : comme un serveur qui aurait émis le certificat de Bob sans le journaliser. La ligne
  // sort, et les suivantes se resserrent : un tel journal n'a pas de trou (un trou, le serveur refuse de le signer,
  // décision 12). Le propriétaire de la base passe outre le REVOKE de seal_app ; tout revient ensuite à l'identique.
  const bobSerial = `(SELECT serial FROM identity_certificates
                      WHERE user_id = (SELECT id FROM users WHERE username = :'bob') AND revoked_at IS NULL)`
  const users = { bob: BOB.username }
  // Un SELECT sur la suppression : psql -At ne rend alors que l'index, sans l'étiquette « DELETE 1 ».
  const index = sql(
    `WITH gone AS (DELETE FROM transparency_log WHERE serial = ${bobSerial} RETURNING leaf_index)
     SELECT leaf_index FROM gone`,
    users,
  )
  expect(index).toMatch(/^\d+$/u)
  // Décalage en deux temps : un seul UPDATE de la clé primaire heurterait la ligne voisine.
  sql(
    `UPDATE transparency_log SET leaf_index = leaf_index + 1000000000 WHERE leaf_index > :'index'`,
    { index },
  )
  sql(
    `UPDATE transparency_log SET leaf_index = leaf_index - 1000000001 WHERE leaf_index > 1000000000`,
  )
  try {
    await bob.reload()
    await expect(
      bob.getByRole('heading', { name: 'Certificat hors du journal de transparence' }),
    ).toBeVisible()
    await expect(bob.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
  } finally {
    sql(
      `UPDATE transparency_log SET leaf_index = leaf_index + 1000000001 WHERE leaf_index >= :'index'`,
      { index },
    )
    sql(
      `UPDATE transparency_log SET leaf_index = leaf_index - 1000000000 WHERE leaf_index > 1000000000`,
    )
    sql(
      `INSERT INTO transparency_log (leaf_index, serial, leaf_hash, appended_at)
       SELECT :'index', serial, sha256('\\x00'::bytea || cert_bytes), now() FROM identity_certificates
       WHERE serial = ${bobSerial}`,
      { ...users, index },
    )
  }
  // Journal rétabli à l'identique : la même tête qu'avant l'attaque, et le blocage se lève au rechargement. Les autres
  // pages, qui ont pu relire le journal pendant l'attaque, rechargent aussi.
  for (const page of [alice, bob, carole]) {
    await page.reload()
  }
  await expect(
    bob.getByRole('heading', { name: 'Certificat hors du journal de transparence' }),
  ).toHaveCount(0)
  await openConversation(bob, new RegExp(ALICE.displayName, 'u'))
})

test('QA-06, KEY-52, KEY-34, KEY-51 @demo : Alice vérifie la clé de Bob ; Bob en change ; l’envoi attend sa nouvelle vérification', async ({
  browser,
}, testInfo) => {
  // KEY-52 : Alice compare l'empreinte de Bob, écran contre écran, puis marque sa clé vérifiée.
  const bobBlocks = await ownBlocks(bob)
  await openConversation(alice, new RegExp(BOB.displayName, 'u'))
  await alice
    .getByRole('button', { name: /^Clé de .Bob. non vérifiée — comparer les empreintes$/u })
    .click()
  expect(await theirBlocks(alice, BOB.displayName)).toBe(bobBlocks)
  await securityPanel(alice).getByRole('button', { name: 'Marquer comme vérifiée' }).click()
  await expect(
    alice.getByRole('button', { name: /^Clé de .Bob. vérifiée — comparer les empreintes$/u }),
  ).toBeVisible()

  // Bob, sur un nouvel appareil, sans sa clé de récupération : il réinitialise son identité.
  const device = await open(browser, testInfo.project.use.baseURL)
  try {
    await signIn(device, BOB.email, PASSWORD)
    await resetIdentity(device)
    await expect(device.getByRole('heading', { level: 1, name: 'Conversations' })).toBeVisible()
    const newBlocks = await ownBlocks(device)
    expect(newBlocks).not.toBe(bobBlocks)

    // KEY-51 : le contact était vérifié ; l'envoi est refusé, le texte gardé, jusqu'à une nouvelle vérification.
    await openConversation(alice, new RegExp(BOB.displayName, 'u'))
    const field = await expectSendRefused(
      /^La clé de .Bob. a changé : acceptez-la avant d’écrire\.$/u,
    )

    await alice
      .getByRole('button', { name: /^Clé de .Bob. modifiée — comparer les empreintes$/u })
      .click()
    await expect(
      securityPanel(alice)
        .getByRole('alert')
        .getByText(/^La clé de .Bob. a changé$/u),
    ).toBeVisible()
    expect(await theirBlocks(alice, BOB.displayName)).toBe(newBlocks)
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

test('16.1 Écoute réseau @demo : la table messages ne contient que du chiffré', () => {
  // TLS 1.3 seul sur le réseau : étape « TLS 1.3 seul » de la CI (TRN-01). Ici, la seconde moitié : la base, une fois
  // tous les messages de la démonstration envoyés (directe, réponse, groupe, après le changement de clé).
  expect(sqlCount(`SELECT count(*) FROM ${RUN_MESSAGES}`, RUN_USERS)).toBe(4)
  for (const word of SECRET_WORDS) {
    expect(
      sqlCount(`SELECT count(*) FROM ${RUN_MESSAGES} AND strpos(m.envelope::text, :'word') > 0`, {
        ...RUN_USERS,
        word,
      }),
      word,
    ).toBe(0)
  }
})

/** Les enveloppes portées par une trame : tout objet du JSON qui a une suite et des encapsulations. */
function envelopesIn(value: unknown): { suite: unknown; encs: unknown[] }[] {
  if (Array.isArray(value)) return value.flatMap(envelopesIn)
  if (typeof value !== 'object' || value === null) return []
  const nested = Object.values(value).flatMap(envelopesIn)
  return 'suite' in value && 'wraps' in value && Array.isArray(value.wraps)
    ? [{ suite: value.suite, encs: value.wraps.map(encOf) }, ...nested]
    : nested
}

/** Le `enc` d'une encapsulation, s'il y en a un. */
function encOf(wrap: unknown): unknown {
  return typeof wrap === 'object' && wrap !== null && 'enc' in wrap ? wrap.enc : undefined
}

test('MSG-50 @demo : chaque message de la démonstration part en X-Wing, suite et encapsulations lues dans les trames', () => {
  const envelopes = frames.flatMap(({ payload }) => {
    try {
      return envelopesIn(JSON.parse(payload))
    } catch {
      return []
    }
  })

  // Directe, réponse, groupe et message après le changement de clé, à l'envoi comme à la réception.
  expect(envelopes.length).toBeGreaterThanOrEqual(8)
  for (const envelope of envelopes) {
    expect(envelope.suite).toBe('SEAL1-XWING-A256GCM-ED25519')
    for (const enc of envelope.encs) {
      // 1 120 octets en base64url sans remplissage.
      expect(typeof enc === 'string' ? enc.length : undefined).toBe(1494)
    }
  }
})

test('QA-07, SEC-24 @demo : aucun texte en clair dans les trames, aucune requête hors de l’origine de SEAL', ({
  baseURL,
}) => {
  // La capture voit les deux sens : des messages sont partis et arrivés.
  expect(
    frames.some(({ direction, payload }) => direction === 'sent' && payload.includes('"msg.send"')),
  ).toBe(true)
  expect(
    frames.some(
      ({ direction, payload }) => direction === 'received' && payload.includes('"msg.new"'),
    ),
  ).toBe(true)
  for (const word of SECRET_WORDS) {
    expect(
      frames.filter(({ payload }) => payload.includes(word)),
      word,
    ).toEqual([])
  }
  // L'origine, schéma compris : une WebSocket wss:// est à l'origine https:// du même hôte.
  const expected = new URL(baseURL ?? 'https://localhost:8443').origin
  const originOf = (url: string) => {
    const target = new URL(url)
    if (target.protocol === 'wss:') return `https://${target.host}`
    if (target.protocol === 'ws:') return `http://${target.host}`
    return target.origin
  }
  expect(urls.length).toBeGreaterThan(0)
  expect(urls.filter((url) => originOf(url) !== expected)).toEqual([])
})
