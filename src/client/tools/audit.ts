// QA-08, ADR 0050 : `npm audit --audit-level=high`, sauf les avis exceptés ci-dessous jusqu'à leur date incluse.
// Lancé par `npm run audit:ci`, dans la CI comme en local.
import { spawnSync } from 'node:child_process'
import { type AuditException, blockingVulnerabilities } from './auditGate.ts'

// ADR 0050 : aucune exception en cours. cross-spawn 7.1.2, adopté le 2026-12-16, a corrigé les trois avis exceptés jusqu'au
// 2026-12-13 (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f).
const EXCEPTIONS: readonly AuditException[] = []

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
