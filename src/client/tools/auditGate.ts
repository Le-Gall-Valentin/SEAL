import { z } from 'zod'

/** Un avis toléré jusqu'à une date incluse (AAAA-MM-JJ, UTC), décidé par un ADR (ADR 0050). */
export interface AuditException {
  readonly advisory: string
  readonly until: string
}

export interface BlockingVulnerability {
  readonly name: string
  readonly severity: 'high' | 'critical'
  readonly advisories: readonly string[]
}

// Format 2 de `npm audit --json` (npm 7 et suivants). Tout autre format lève une erreur : échec fermé.
const ReportSchema = z.object({
  auditReportVersion: z.literal(2),
  vulnerabilities: z.record(
    z.string(),
    z.object({
      name: z.string(),
      severity: z.enum(['info', 'low', 'moderate', 'high', 'critical']),
      via: z.array(z.union([z.string(), z.object({ url: z.string() })])),
    }),
  ),
})

type Vulnerabilities = z.infer<typeof ReportSchema>['vulnerabilities']

const GITHUB_ADVISORY =
  /^https:\/\/github\.com\/advisories\/(GHSA(?:-[23456789cfghjmpqrvwx]{4}){3})$/

interface Advisories {
  readonly ids: ReadonlySet<string>
  // Faux si une dépendance citée est introuvable ou forme un cycle : rien ne permet alors d'excuser le paquet.
  readonly complete: boolean
}

function advisoriesOf(
  vulnerabilities: Vulnerabilities,
  name: string,
  visiting: ReadonlySet<string>,
): Advisories {
  const entry = vulnerabilities[name]
  if (entry === undefined || visiting.has(name)) return { ids: new Set(), complete: false }
  const ids = new Set<string>()
  let complete = true
  for (const via of entry.via) {
    if (typeof via === 'string') {
      const nested = advisoriesOf(vulnerabilities, via, new Set([...visiting, name]))
      nested.ids.forEach((id) => ids.add(id))
      complete &&= nested.complete
    } else {
      ids.add(GITHUB_ADVISORY.exec(via.url)?.[1] ?? via.url)
    }
  }
  return { ids, complete }
}

/**
 * QA-08 : vulnérabilités hautes ou critiques qui font échouer la CI. Un paquet n'est excusé que si tous ses avis, y
 * compris ceux de ses dépendances, sont exceptés à la date `today` (AAAA-MM-JJ, UTC) : ADR 0050, sur le modèle de
 * l'ADR 0028.
 */
export function blockingVulnerabilities(
  report: unknown,
  exceptions: readonly AuditException[],
  today: string,
): readonly BlockingVulnerability[] {
  const { vulnerabilities } = ReportSchema.parse(report)
  const tolerated = new Set(
    exceptions.filter(({ until }) => today <= until).map(({ advisory }) => advisory),
  )
  const blocking: BlockingVulnerability[] = []
  for (const [name, { severity }] of Object.entries(vulnerabilities)) {
    if (severity !== 'high' && severity !== 'critical') continue
    const { ids, complete } = advisoriesOf(vulnerabilities, name, new Set())
    const advisories = [...ids].sort()
    if (complete && advisories.length > 0 && advisories.every((id) => tolerated.has(id))) continue
    blocking.push({ name, severity, advisories })
  }
  return blocking.sort((a, b) => a.name.localeCompare(b.name))
}
