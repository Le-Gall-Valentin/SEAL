/**
 * AUTH-55, ACC-01, ADR 0062 (décision 6) : l'identifiant du compte, caché, à côté d'un mot de passe, pour que le
 * gestionnaire de mots de passe associe celui-ci au bon compte. Sans nom, il ne part dans aucune requête ; masqué, il
 * ne prend pas le focus et reste hors de l'arbre d'accessibilité.
 */
export function HiddenUsernameField({ username }: { readonly username: string }) {
  return <input type="text" hidden readOnly autoComplete="username" value={username} />
}
