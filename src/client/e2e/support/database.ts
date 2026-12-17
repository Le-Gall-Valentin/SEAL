import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * CDC 16.1 : écriture ou lecture directe en base, comme le ferait un serveur compromis ou un voleur de la base. psql
 * s'exécute dans le conteneur de la base, sous le rôle propriétaire et avec ses propres variables (aucun secret lu
 * ici). Rend la sortie brute (`-At`) : une valeur par ligne, sans en-tête.
 */
export function sql(statement: string): string {
  return execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      'psql -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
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
