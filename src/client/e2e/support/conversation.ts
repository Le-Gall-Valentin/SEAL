import { expect, type Locator, type Page } from '@playwright/test'

// Amitiés, conversations et trames des parcours de bout en bout (FRD-01, FRD-04, GRP-01, KEY-52, QA-07).

/** Panneau « Sécurité de la conversation » : aside sur ordinateur, dialogue sur tablette et téléphone. */
export function securityPanel(page: Page): Locator {
  const name = 'Sécurité de la conversation'
  return page.getByRole('complementary', { name }).or(page.getByRole('dialog', { name }))
}

/**
 * FRD-01, FRD-04 : l'invitant envoie une invitation depuis Amis, l'invité l'accepte dans l'onglet Invitations. Les
 * deux comptes deviennent amis.
 */
export async function befriend(
  inviter: Page,
  inviterDisplayName: string,
  invitee: Page,
  inviteeUsername: string,
) {
  await inviter.goto('/amis')
  await inviter.getByLabel('Identifiant').fill(inviteeUsername)
  await inviter.getByRole('button', { name: 'Envoyer l’invitation' }).click()
  await expect(inviter.getByRole('status')).toContainText(
    `Invitation envoyée à @${inviteeUsername}.`,
  )
  await invitee.goto('/amis?onglet=invitations')
  await invitee.getByRole('button', { name: `Accepter — ${inviterDisplayName}` }).click()
  await expect(invitee.getByText('Aucune invitation reçue.')).toBeVisible()
}

/** Un membre à ajouter : ce que l'on tape dans « Membres », et son nom affiché dans la liste proposée. */
export interface Member {
  readonly search: string
  readonly displayName: string
}

/** GRP-01, CNV-03 : « Nouvelle conversation », « Groupe », nom et membres, puis « Créer le groupe (n) ». */
export async function createGroup(page: Page, name: string, members: readonly Member[]) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Nouvelle conversation' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Nouvelle conversation' })
  await dialog.getByRole('radio', { name: 'Groupe' }).click()
  await dialog.getByLabel('Nom du groupe').fill(name)
  for (const member of members) {
    await dialog.getByRole('combobox', { name: 'Membres' }).fill(member.search)
    await dialog.getByRole('option', { name: member.displayName }).click()
  }
  await dialog
    .getByRole('button', { name: `Créer le groupe (${String(members.length + 1)})` })
    .click()
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible()
}

/** Sens d'une trame WebSocket, vu du navigateur. */
export type FrameDirection = 'sent' | 'received'

/** Une trame WebSocket, telle qu'elle passe sur le fil (texte JSON du protocole). */
export interface Frame {
  readonly direction: FrameDirection
  readonly payload: string
}

/**
 * QA-07 : chaque trame WebSocket de la page, envoyée ou reçue, s'ajoute à `frames`. À brancher avant la navigation :
 * la socket naît avec la page.
 */
export function recordFrames(page: Page, frames: Frame[]) {
  page.on('websocket', (socket) => {
    const record = (direction: FrameDirection) => (frame: { payload: string | Buffer }) => {
      frames.push({
        direction,
        payload: typeof frame.payload === 'string' ? frame.payload : frame.payload.toString(),
      })
    }
    socket.on('framesent', record('sent'))
    socket.on('framereceived', record('received'))
  })
}
