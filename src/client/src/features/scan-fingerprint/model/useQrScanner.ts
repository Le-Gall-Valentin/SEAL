import { type RefObject, useEffect, useRef, useState } from 'react'
import { decodeQr } from '../lib/decodeQr'
import { useCamera } from './cameraPort'

/** Où en est la caméra : en route, en lecture, refusée par l'utilisateur, ou absente. */
export type ScannerState = 'starting' | 'scanning' | 'denied' | 'unavailable'

/** Largeur des images décodées : assez pour un QR de 45 modules, assez petite pour une image par trame. */
const DECODE_WIDTH = 640

/** L'erreur de `getUserMedia` : un refus de l'utilisateur ou de la politique, sinon une caméra introuvable. */
function stateOf(error: unknown): ScannerState {
  return error instanceof DOMException &&
    (error.name === 'NotAllowedError' || error.name === 'SecurityError')
    ? 'denied'
    : 'unavailable'
}

/**
 * KEY-53, ADR 0059 (décision 4) : tant que `active`, la caméra filme dans `videoRef` et chaque trame passe à `jsqr` ;
 * `onText` reçoit chaque QR lu et rend vrai pour continuer. Faux arrête la caméra sur-le-champ, avant la trame
 * suivante : une décision n'est prise qu'une fois. Les pistes s'arrêtent aussi quand `active` tombe, au démontage et
 * sur une erreur : la caméra ne reste jamais allumée derrière le dialogue.
 */
export function useQrScanner(
  active: boolean,
  onText: (text: string) => boolean,
): { readonly state: ScannerState; readonly videoRef: RefObject<HTMLVideoElement | null> } {
  const camera = useCamera()
  const videoRef = useRef<HTMLVideoElement>(null)
  const onTextRef = useRef(onText)
  const [state, setState] = useState<ScannerState>('starting')
  useEffect(() => {
    onTextRef.current = onText
  })
  useEffect(() => {
    if (!active) {
      return
    }
    let stopped = false
    let stream: MediaStream | null = null
    let frame = 0
    // L'élément vidéo est rendu avec `active` : le même sert à l'ouverture et au nettoyage.
    const video = videoRef.current
    const stop = () => {
      stopped = true
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => {
        track.stop()
      })
    }
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const read = () => {
      if (stopped || video === null || context === null) {
        return
      }
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        const scale = Math.min(1, DECODE_WIDTH / video.videoWidth)
        canvas.width = Math.round(video.videoWidth * scale)
        canvas.height = Math.round(video.videoHeight * scale)
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const text = decodeQr(context.getImageData(0, 0, canvas.width, canvas.height))
        if (text !== null && !onTextRef.current(text)) {
          stop()
          return
        }
      }
      frame = requestAnimationFrame(read)
    }
    camera.open().then(
      (opened) => {
        if (stopped) {
          opened.getTracks().forEach((track) => {
            track.stop()
          })
          return
        }
        stream = opened
        if (video !== null) {
          video.srcObject = opened
          // A10 : une lecture refusée par le navigateur laisse l'image figée ; la lecture des trames continue.
          void video.play().catch(() => undefined)
        }
        setState('scanning')
        frame = requestAnimationFrame(read)
      },
      (error: unknown) => {
        if (!stopped) {
          setState(stateOf(error))
        }
      },
    )
    return () => {
      stop()
      if (video !== null) {
        video.srcObject = null
      }
    }
  }, [active, camera])
  return { state, videoRef }
}
