import type { ICamera } from './ICamera'

/**
 * KEY-53, ADR 0059 (décision 4) : `getUserMedia`, vidéo seule, caméra arrière de préférence. Sans `mediaDevices`
 * (contexte non sécurisé, navigateur ancien), l'appareil est traité comme sans caméra.
 */
export const browserCamera: ICamera = {
  open() {
    if (!('mediaDevices' in navigator)) {
      return Promise.reject(new DOMException('Aucune caméra', 'NotFoundError'))
    }
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
  },
}
