import { QRCodeSVG } from 'qrcode.react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ICamera } from '../../api/ICamera'

/** Une fausse caméra et les pistes qu'elle a ouvertes, pour vérifier qu'elles s'arrêtent. */
export interface FakeCamera extends ICamera {
  readonly opened: MediaStream[]
}

/** Une caméra qui filme le QR de `text` : un canvas redessiné dix fois par seconde, comme un flux vidéo réel. */
export async function qrCamera(text: string): Promise<FakeCamera> {
  const image = new Image()
  const svg = renderToStaticMarkup(
    createElement(QRCodeSVG, { value: text, size: 256, marginSize: 4, level: 'M' }),
  )
  // Le rendu React omet l'espace de noms, sans lequel le navigateur ne lit pas l'image.
  const standalone = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standalone)}`
  await image.decode()
  const opened: MediaStream[] = []
  return {
    opened,
    open() {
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
      const timer = setInterval(draw, 100)
      const stream = canvas.captureStream(10)
      stream.getTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          clearInterval(timer)
        })
      })
      opened.push(stream)
      return Promise.resolve(stream)
    },
  }
}

/** Une caméra qui échoue comme `getUserMedia` : `NotAllowedError` (refus) ou `NotFoundError` (aucune caméra). */
export function failingCamera(name: 'NotAllowedError' | 'NotFoundError'): FakeCamera {
  return { opened: [], open: () => Promise.reject(new DOMException('caméra', name)) }
}

/** Une caméra qui répond quand le test le décide, pour fermer le dialogue avant son ouverture. */
export function deferredCamera(camera: FakeCamera): FakeCamera & { readonly answer: () => void } {
  let answer: () => void = () => undefined
  const pending = new Promise<void>((resolve) => {
    answer = resolve
  })
  return {
    opened: camera.opened,
    open: () => pending.then(() => camera.open()),
    answer: () => {
      answer()
    },
  }
}
