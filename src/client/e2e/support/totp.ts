import { createHmac } from 'node:crypto'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** RFC 4648 : la clé de configuration affichée par Dialogue-2FA, en base32 sans remplissage. */
function base32Decode(text: string): Buffer {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of text.replace(/[\s=]/gu, '').toUpperCase()) {
    const index = BASE32.indexOf(char)
    if (index < 0) {
      throw new Error(`caractère base32 inattendu : ${char}`)
    }
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >>> bits) & 0xff)
    }
  }
  return Buffer.from(bytes)
}

/** Le pas TOTP de 30 secondes d'un instant (AUTH-40, RFC 6238). */
export function totpStep(at: number = Date.now()): number {
  return Math.floor(at / 30_000)
}

/**
 * AUTH-40 : le code à 6 chiffres d'une application d'authentification pour `step` (RFC 4226 et 6238, HMAC-SHA1), tel
 * que le test le calculerait sur un téléphone. Le module crypto de Node ne sert qu'au test, jamais au client.
 */
export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f
  const binary = digest.readUInt32BE(offset) & 0x7fffffff
  return String(binary % 1_000_000).padStart(6, '0')
}
