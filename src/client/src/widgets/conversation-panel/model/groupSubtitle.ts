/**
 * CNV-04, maquette Conv-Ordinateur (« Camille, Mathis, Inès et vous ») ; constat 12 de l'audit fonctionnel : seul,
 * « Vous » ; ancien membre (CNV-07, maquette Etats-Fil), les membres restants seulement, comme le compte des infos du
 * groupe. `format` met la liste en phrase dans la langue choisie.
 */
export function groupSubtitle(
  others: readonly string[],
  left: boolean,
  format: (list: readonly string[]) => string,
  words: { readonly you: string; readonly youAlone: string },
): string {
  if (left) {
    return others.length === 0 ? '' : format(others)
  }
  return others.length === 0 ? words.youAlone : format([...others, words.you])
}
