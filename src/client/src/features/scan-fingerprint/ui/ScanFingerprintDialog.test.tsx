import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { fingerprintQrPayload } from '@/entities/key'
import { CameraProvider } from '../model/cameraPort'
import { type FakeCamera, failingCamera, qrCamera } from '../model/testing/qrCamera'
import { ScanFingerprintButton } from './ScanFingerprintButton'

const BOB = {
  userId: '0193a1c2-7d4e-7a10-9b3c-5e6f7a8b9c0b',
  fingerprint: '29E9C1694564624662CCEA21BAE28389594171A501E7BE963EE4D56DFE10C210',
  firstName: 'Bob',
}
/** Le prénom isolé (isolate) : des marques d'isolement bidirectionnel l'entourent, invisibles à l'écran. */
const bob = (before: string, after = '') => new RegExp(`${before}\u2068?Bob\u2069?${after}`)
const CAROLE_FP = '68BF379DD8F88A02FCF6F9145068D8D983CA38C91D4789BD38DB26BDD3FF0DF5'

async function open(camera: FakeCamera, onVerify = vi.fn(() => Promise.resolve(true))) {
  const screen = await render(
    <CameraProvider api={camera}>
      <ScanFingerprintButton contact={BOB} onVerify={onVerify} />
    </CameraProvider>,
  )
  await screen.getByRole('button', { name: bob('Scanner le QR de ') }).click()
  return {
    screen,
    dialog: screen.getByRole('dialog', { name: bob('Scanner le QR de ') }),
    onVerify,
  }
}

const stopped = (camera: FakeCamera) =>
  camera.opened.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended'))

describe('features/scan-fingerprint : « Scanner le QR de … » (KEY-53, ADR 0059, Confiance-Cles)', () => {
  it('KEY-53 : le QR de Bob vérifie sa clé, une seule fois, et la caméra s’arrête', async () => {
    const camera = await qrCamera(fingerprintQrPayload(BOB.userId, BOB.fingerprint))
    const { dialog, onVerify } = await open(camera)

    await expect.element(dialog.getByRole('status')).toMatchTextContent(bob('Clé de ', ' vérifiée'))
    expect(onVerify).toHaveBeenCalledTimes(1)
    expect(stopped(camera)).toBe(true)

    await dialog.getByRole('button', { name: 'Terminé' }).click()
    await expect.element(dialog).not.toBeInTheDocument()
  })

  it('KEY-53 : le QR de Carole dans la conversation avec Bob ne vérifie rien', async () => {
    const camera = await qrCamera(
      fingerprintQrPayload('0193a1c2-7d4e-7a10-9b3c-5e6f7a8b9c0c', CAROLE_FP),
    )
    const { dialog, onVerify } = await open(camera)

    await expect
      .element(dialog.getByRole('alert'))
      .toMatchTextContent(bob('Ce QR n’est pas celui de '))
    expect(onVerify).not.toHaveBeenCalled()
    expect(stopped(camera)).toBe(true)
    // « Réessayer » rouvre la caméra ; le même QR mène à la même issue, toujours sans rien vérifier.
    await dialog.getByRole('button', { name: 'Réessayer' }).click()
    await expect.poll(() => camera.opened.length).toBe(2)
    await expect
      .element(dialog.getByRole('alert'))
      .toMatchTextContent(bob('Ce QR n’est pas celui de '))
    expect(onVerify).not.toHaveBeenCalled()
  })

  it('KEY-53 : le compte de Bob avec une autre empreinte ne correspond pas', async () => {
    const camera = await qrCamera(fingerprintQrPayload(BOB.userId, CAROLE_FP))
    const { dialog, onVerify } = await open(camera)

    await expect
      .element(dialog.getByRole('alert'))
      .toMatchTextContent(bob('Ce QR ne correspond pas à la clé de '))
    expect(onVerify).not.toHaveBeenCalled()
  })

  it('KEY-53 : un QR étranger à SEAL est signalé, et la lecture continue', async () => {
    const camera = await qrCamera('https://exemple.ca')
    const { dialog, onVerify } = await open(camera)

    await expect
      .element(dialog.getByRole('status'))
      .toHaveTextContent('Ce QR n’est pas une empreinte SEAL.')
    expect(onVerify).not.toHaveBeenCalled()
    expect(stopped(camera)).toBe(false)

    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect.element(dialog).not.toBeInTheDocument()
    expect(stopped(camera)).toBe(true)
  })

  it('KEY-53 : une vérification refusée par le registre est annoncée comme un QR qui ne correspond pas', async () => {
    const camera = await qrCamera(fingerprintQrPayload(BOB.userId, BOB.fingerprint))
    const { dialog } = await open(
      camera,
      vi.fn(() => Promise.resolve(false)),
    )

    await expect
      .element(dialog.getByRole('alert'))
      .toMatchTextContent(bob('Ce QR ne correspond pas à la clé de '))
  })

  it('KEY-53 : caméra refusée, ou absente', async () => {
    const denied = await open(failingCamera('NotAllowedError'))
    await expect
      .element(denied.dialog.getByRole('alert'))
      .toMatchTextContent(/Accès à la caméra refusé/)
    await denied.dialog.getByRole('button', { name: 'Fermer' }).last().click()
    await expect.element(denied.dialog).not.toBeInTheDocument()
    await denied.screen.unmount()

    const absent = await open(failingCamera('NotFoundError'))
    await expect
      .element(absent.dialog.getByRole('status'))
      .toMatchTextContent(/Aucune caméra sur cet appareil/)
  })

  it('KEY-53 : la clé vérifiée masque le bouton, mais le dialogue ouvert reste jusqu’à « Terminé »', async () => {
    const camera = await qrCamera(fingerprintQrPayload(BOB.userId, BOB.fingerprint))
    let available = true
    const screen = await render(
      <CameraProvider api={camera}>
        <ScanFingerprintButton
          contact={BOB}
          available={available}
          onVerify={() => Promise.resolve(true)}
        />
      </CameraProvider>,
    )
    await screen.getByRole('button', { name: bob('Scanner le QR de ') }).click()
    const dialog = screen.getByRole('dialog', { name: bob('Scanner le QR de ') })
    await expect.element(dialog.getByRole('status')).toMatchTextContent(bob('Clé de ', ' vérifiée'))

    // Comme le panneau une fois la clé vérifiée : le bouton n'est plus offert.
    available = false
    await screen.rerender(
      <CameraProvider api={camera}>
        <ScanFingerprintButton
          contact={BOB}
          available={available}
          onVerify={() => Promise.resolve(true)}
        />
      </CameraProvider>,
    )

    await expect
      .element(screen.getByRole('button', { name: bob('Scanner le QR de ') }))
      .not.toBeInTheDocument()
    await expect.element(dialog.getByRole('status')).toMatchTextContent(bob('Clé de ', ' vérifiée'))
    await dialog.getByRole('button', { name: 'Terminé' }).click()
    await expect.element(dialog).not.toBeInTheDocument()
  })
})
