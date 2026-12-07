/** Égalité de deux suites d'octets publiques (clés publiques, identifiants) ; jamais pour comparer un secret. */
export function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

/** Hexadécimal en majuscules d'une suite d'octets publique (empreintes). */
export function upperHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}
