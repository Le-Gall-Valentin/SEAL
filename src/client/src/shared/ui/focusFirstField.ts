/**
 * WCAG 2.4.3, ADR 0062 (décision 8) : porte le focus sur le premier champ de saisie de `root` qui peut le prendre,
 * en sautant un champ désactivé, de type `hidden`, ou masqué (attribut `hidden`, parent masqué, comme l'identifiant
 * caché des gestionnaires de mots de passe). Sans champ, le focus ne bouge pas.
 */
export function focusFirstField(root: ParentNode): void {
  const fields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input:not([disabled]):not([type="hidden"]), textarea:not([disabled])',
  )
  for (const field of fields) {
    if (field.checkVisibility()) {
      field.focus()
      return
    }
  }
}
