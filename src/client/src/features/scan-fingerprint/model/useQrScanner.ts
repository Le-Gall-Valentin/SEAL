import { type RefObject, useEffect, useRef, useState } from 'react'
import { decodeQr } from '../lib/decodeQr'
import { useCamera } from './cameraPort'

/** Où en est la caméra : en route, en lecture, refusée par l'utilisateur, ou absente. */
export type ScannerState = 'starting' | 'scanning' | 'denied' | 'unavailable'

/** Largeur des images décodées : assez pour un QR de 45 modules, assez petite pour une image par trame. */
const DECODE_WIDTH = 640

/**
 * Intervalle entre deux décodages : jsQR prend de quelques à près de deux cents millisecondes par image sur le fil
 * principal ; à ce rythme, l'interface reste fluide et « Annuler » répond, et un QR présenté est lu en moins d'une
 * seconde.
 */
export const SCAN_INTERVAL_MS = 150

/** L'erreur de `getUserMedia` : un refus de l'utilisateur ou de la politique, sinon une caméra introuvable. */
function stateOf(error: unknown): ScannerState {
  return error instanceof DOMException &&
    (error.name === 'NotAllowedError' || error.name === 'SecurityError')
    ? 'denied'
    : 'unavailable'
}

/**
 * KEY-53, ADR 0059 (décision 4) : tant que `active`, la caméra filme dans `videoRef` et une image toutes les
 * `SCAN_INTERVAL_MS` passe à `jsqr` ; `onText` reçoit chaque QR lu et rend vrai pour continuer. Faux arrête la caméra
 * sur-le-champ, avant l'image suivante : une décision n'est prise qu'une fois. Les pistes s'arrêtent aussi quand
 * `active` tombe, au démontage et sur une erreur ; une caméra perdue en cours de lecture (piste terminée) rend
 * l'état `unavailable` (A10). L'état part de `starting` à chaque montage : le dialogue remonte la lecture à chaque essai.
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
    let timer: ReturnType<typeof setTimeout> | undefined
    // L'élément vidéo est rendu avec `active` : le même sert à l'ouverture et au nettoyage.
    const video = videoRef.current
    const stop = () => {
      stopped = true
      clearTimeout(timer)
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
        const width = Math.round(video.videoWidth * scale)
        const height = Math.round(video.videoHeight * scale)
        // Réaffecter la taille réalloue le canevas : seulement quand la vidéo en change.
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const text = decodeQr(context.getImageData(0, 0, canvas.width, canvas.height))
        if (text !== null && !onTextRef.current(text)) {
          stop()
          return
        }
      }
      timer = setTimeout(read, SCAN_INTERVAL_MS)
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
        opened.getVideoTracks().forEach((track) => {
          track.addEventListener('ended', () => {
            if (!stopped) {
              stop()
              setState('unavailable')
            }
          })
        })
        if (video !== null) {
          video.srcObject = opened
          // A10 : une lecture refusée par le navigateur laisse l'image figée ; la lecture des trames continue.
          void video.play().catch(() => undefined)
        }
        setState('scanning')
        read()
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
