import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const VARIABLE = /^[a-z][a-z0-9_]*$/u

/**
 * CDC 16.1 : écriture ou lecture directe en base, comme le ferait un serveur compromis ou un voleur de la base. psql
 * s'exécute dans le conteneur de la base, sous le rôle propriétaire et avec ses propres variables (aucun secret lu
 * ici). Rend la sortie brute (`-At`) : une valeur par ligne, sans en-tête.
 *
 * Les valeurs passent par des variables psql (`-v nom=valeur`), citées dans la requête par `:'nom'` : aucune n'est
 * collée dans le texte SQL, et la commande du conteneur reste fixe (`"$@"`).
 */
export function sql(statement: string, variables: Readonly<Record<string, string>> = {}): string {
  const options = Object.entries(variables).flatMap(([name, value]) => {
    if (!VARIABLE.test(name)) throw new Error(`nom de variable psql refusé : ${name}`)
    return ['-v', `${name}=${value}`]
  })
  return execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      'psql -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"',
      'sh',
      ...options,
    ],
    {
      cwd: fileURLToPath(new URL('../../..', import.meta.url)),
      input: statement,
      encoding: 'utf8',
      // L'erreur de psql dans celle du test, plutôt que sur la sortie du lanceur.
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  ).trim()
}

/** Un `SELECT count(*)` : une sortie qui n'est pas un entier fait échouer le test, au lieu de valoir 0. */
export function sqlCount(
  statement: string,
  variables: Readonly<Record<string, string>> = {},
): number {
  const output = sql(statement, variables)
  if (!/^\d+$/u.test(output)) throw new Error(`compte attendu, psql a rendu : ${output}`)
  return Number(output)
}
