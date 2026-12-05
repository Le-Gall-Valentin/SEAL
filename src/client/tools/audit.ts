// QA-08, ADR 0050 : `npm audit --audit-level=high`, sauf les avis exceptés ci-dessous jusqu'à leur date incluse.
// Lancé par `npm run audit:ci`, dans la CI comme en local.
import { spawnSync } from 'node:child_process'
import { type AuditException, blockingVulnerabilities } from './auditGate.ts'

const EXCEPTIONS: readonly AuditException[] = [
  // cross-spawn 7.0.6, tiré par ESLint, outillage de développement seulement ; le correctif 7.1.x, publié le
  // 2026-11-29, devient admissible par A03 le 2026-12-13 : la mise à jour retire alors cette ligne.
  { advisory: 'GHSA-ghv9-86vm-4v8m', until: '2026-12-13' },
  // Même paquet, même correctif (7.1.0), avis publié le 2026-12-03 : même échéance (ADR 0050, amendement du 2026-12-04).
  { advisory: 'GHSA-m6qr-m48x-3xhh', until: '2026-12-13' },
  // Troisième avis, corrigé en 7.1.1 ; la mise à jour du 13 décembre (7.1.2) retire les trois lignes.
  { advisory: 'GHSA-w3gc-668g-rf8f', until: '2026-12-13' },
]

const audit = spawnSync('npm', ['audit', '--json'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
const today = new Date().toISOString().slice(0, 10)

try {
  const blocking = blockingVulnerabilities(JSON.parse(audit.stdout), EXCEPTIONS, today)
  for (const { advisory, until } of EXCEPTIONS) {
    console.log(
      today <= until
        ? `Excepté jusqu'au ${until} inclus : ${advisory}`
        : `Exception expirée le ${until} : ${advisory}`,
    )
  }
  for (const { name, severity, advisories } of blocking) {
    console.error(`${severity} : ${name} (${advisories.join(', ') || 'avis introuvable'})`)
  }
  process.exitCode = blocking.length === 0 ? 0 : 1
} catch (error) {
  console.error(
    'Rapport de npm audit illisible :',
    error instanceof Error ? error.message : error,
    audit.stderr,
  )
  process.exitCode = 1
}
