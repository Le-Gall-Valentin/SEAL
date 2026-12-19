import jsQR from 'jsqr'
import { afterEach, describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { KeyQrButton } from './KeyQrButton'

const USER = '0193a1c2-7d4e-7a10-9b3c-5e6f7a8b9c01'
const FINGERPRINT = '68BF379DD8F88A02FCF6F9145068D8D983CA38C91D4789BD38DB26BDD3FF0DF5'

/** Le texte du QR affiché, tel qu'une caméra le lirait : le SVG rendu en image, puis décodé par jsQR. */
async function readQr(svg: SVGSVGElement): Promise<string | null> {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 400
  const context = canvas.getContext('2d')
  if (context === null) {
    return null
  }
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, 400, 400)
  context.drawImage(image, 20, 20, 360, 360)
  const pixels = context.getImageData(0, 0, 400, 400)
  return jsQR(pixels.data, pixels.width, pixels.height)?.data ?? null
}

describe('entities/key : « Faire scanner votre clé » (KEY-53, ADR 0059, Confiance-Cles)', () => {
  it('KEY-53 : le bouton ouvre le QR de votre empreinte, avec votre identifiant et les 16 blocs', async () => {
    const screen = await render(
      <KeyQrButton
        userId={USER}
        username="valentin.dupont"
        fingerprint={FINGERPRINT}
        label="Afficher le QR de votre clé"
        eyebrow="Mes clés"
        className=""
      />,
    )

    await screen.getByRole('button', { name: 'Afficher le QR de votre clé' }).click()

    const dialog = screen.getByRole('dialog', { name: 'Faire scanner votre clé' })
    await expect.element(dialog).toBeVisible()
    await expect.element(dialog.getByText('Mes clés')).toBeVisible()
    await expect.element(dialog.getByText('@valentin.dupont')).toBeVisible()
    // ADR 0059 (décision 14) : le QR porte l'UUID du compte, pas l'identifiant (nom d'utilisateur).
    await expect
      .element(
        dialog.getByText(
          'Votre contact scanne ce QR depuis votre conversation, dans « Sécurité de la conversation ». Il ne porte que le numéro de votre compte et l’empreinte de votre clé : rien de secret.',
        ),
      )
      .toBeVisible()
    await expect
      .element(
        dialog.getByRole('group', {
          name: 'Empreinte de votre clé, en blocs de quatre caractères',
        }),
      )
      .toMatchTextContent(/^68BF379DD8F88A02.*0DF5$/)
    const qr = dialog.getByRole('img', { name: 'QR de l’empreinte de votre clé' }).element()
    expect(qr).toBeInstanceOf(SVGSVGElement)
    expect(await readQr(qr as SVGSVGElement)).toBe(
      `SEAL-fpr-v1:${USER}:${FINGERPRINT.toLowerCase()}`,
    )

    await dialog.getByRole('button', { name: 'Fermer' }).last().click()
    await expect.element(dialog).not.toBeInTheDocument()
  })

  describe('KEY-53 : sur téléphone', () => {
    afterEach(async () => {
      await page.viewport(1280, 800)
    })

    it('check-ui : à 390 px, le QR et les blocs tiennent dans le dialogue, sans défilement horizontal', async () => {
      await page.viewport(390, 844)
      const screen = await render(
        <KeyQrButton
          userId={USER}
          username="valentin.dupont"
          fingerprint={FINGERPRINT}
          label="Afficher le QR de votre clé"
          eyebrow="Mes clés"
          className=""
        />,
      )

      await screen.getByRole('button', { name: 'Afficher le QR de votre clé' }).click()

      const dialog = screen.getByRole('dialog').element()
      await expect.element(screen.getByRole('img', { name: /QR/ })).toBeVisible()
      const right = dialog.getBoundingClientRect().right
      for (const element of dialog.querySelectorAll('*')) {
        expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(right + 0.5)
      }
      for (const element of [dialog, ...dialog.querySelectorAll('*')]) {
        expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1)
      }
    })
  })
})
