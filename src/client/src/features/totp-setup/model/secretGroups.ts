/** AUTH-40, Dialogue-2FA : la clé en groupes de 4, deux lignes de 4 groupes (« KQ7M X3PA 2LVD R6WN »). */
export function secretLines(secret: string): readonly string[] {
  const groups = secret.match(/.{1,4}/g) ?? []
  const lines: string[] = []
  for (let index = 0; index < groups.length; index += 4) {
    lines.push(groups.slice(index, index + 4).join(' '))
  }
  return lines
}

/** AUTH-43 : le fichier « Télécharger (.txt) », un code par ligne. */
export function recoveryCodesText(codes: readonly string[]): string {
  return `${codes.join('\n')}\n`
}
