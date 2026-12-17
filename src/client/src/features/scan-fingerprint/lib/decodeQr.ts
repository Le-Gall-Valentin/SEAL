import jsQR from 'jsqr'

/** KEY-53, ADR 0059 (décision 4) : le texte d'un QR présent dans l'image, ou `null`. `jsqr` ne voit que des pixels. */
export function decodeQr(image: ImageData): string | null {
  return (
    jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null
  )
}
