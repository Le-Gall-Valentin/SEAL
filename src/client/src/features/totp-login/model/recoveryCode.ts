/** AUTH-43 : 16 caractères base32, montrés par groupes de 4 séparés de tirets. */
const GROUP = 4
const LENGTH = 16
const COMPLETE = /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/

/** Majuscules, lettres et chiffres seulement, tirets remis tous les 4 caractères ; au plus 16 caractères. */
export function formatRecoveryCode(raw: string): string {
  const compact = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, LENGTH)
  const groups: string[] = []
  for (let index = 0; index < compact.length; index += GROUP) {
    groups.push(compact.slice(index, index + GROUP))
  }
  return groups.join('-')
}

export function isRecoveryCode(formatted: string): boolean {
  return COMPLETE.test(formatted)
}
