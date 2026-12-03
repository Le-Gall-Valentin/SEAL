import { describe, expect, it } from 'vitest'
import { type AuditException, blockingVulnerabilities } from './auditGate.ts'

const ADVISORY = 'GHSA-ghv9-86vm-4v8m'
const OTHER = 'GHSA-fc5q-39xc-vjpf'

const advisory = (id: string, severity: string) => ({
  source: 1,
  name: 'cross-spawn',
  dependency: 'cross-spawn',
  title: 'titre',
  url: `https://github.com/advisories/${id}`,
  severity,
  range: '>=7.0.0 <7.1.0',
})

const report = (vulnerabilities: Record<string, { severity: string; via: unknown[] }>) => ({
  auditReportVersion: 2,
  vulnerabilities: Object.fromEntries(
    Object.entries(vulnerabilities).map(([name, entry]) => [name, { name, effects: [], ...entry }]),
  ),
  metadata: {},
})

const crossSpawn = report({
  'cross-spawn': { severity: 'critical', via: [advisory(ADVISORY, 'critical')] },
})
const excepted: readonly AuditException[] = [{ advisory: ADVISORY, until: '2026-12-13' }]

describe('blockingVulnerabilities (QA-08, ADR 0050)', () => {
  it('QA-08 : sans exception, une vulnérabilité critique bloque', () => {
    expect(blockingVulnerabilities(crossSpawn, [], '2026-12-03')).toEqual([
      { name: 'cross-spawn', severity: 'critical', advisories: [ADVISORY] },
    ])
  })

  it('QA-08 : un rapport sans vulnérabilité haute ni critique ne bloque pas', () => {
    const moderate = report({ x: { severity: 'moderate', via: [advisory(OTHER, 'moderate')] } })

    expect(blockingVulnerabilities(moderate, [], '2026-12-03')).toEqual([])
  })

  it('ADR 0050 : l’avis excepté ne bloque pas jusqu’au jour dit inclus', () => {
    expect(blockingVulnerabilities(crossSpawn, excepted, '2026-12-03')).toEqual([])
    expect(blockingVulnerabilities(crossSpawn, excepted, '2026-12-13')).toEqual([])
  })

  it('ADR 0050 : passé la date, l’exception tombe et la vulnérabilité bloque de nouveau', () => {
    expect(blockingVulnerabilities(crossSpawn, excepted, '2026-12-14')).toHaveLength(1)
  })

  it('ADR 0050 : un autre avis sur le même paquet bloque malgré l’exception', () => {
    const twice = report({
      'cross-spawn': {
        severity: 'critical',
        via: [advisory(ADVISORY, 'critical'), advisory(OTHER, 'high')],
      },
    })

    expect(blockingVulnerabilities(twice, excepted, '2026-12-03')).toEqual([
      { name: 'cross-spawn', severity: 'critical', advisories: [OTHER, ADVISORY] },
    ])
  })

  it('ADR 0050 : un paquet vulnérable par une dépendance suit les avis de cette dépendance', () => {
    const chain = report({
      'cross-spawn': { severity: 'critical', via: [advisory(ADVISORY, 'critical')] },
      eslint: { severity: 'critical', via: ['cross-spawn'] },
      other: { severity: 'high', via: [advisory(OTHER, 'high')] },
      tool: { severity: 'high', via: ['eslint', 'other'] },
    })

    expect(blockingVulnerabilities(chain, excepted, '2026-12-03')).toEqual([
      { name: 'other', severity: 'high', advisories: [OTHER] },
      { name: 'tool', severity: 'high', advisories: [OTHER, ADVISORY] },
    ])
  })

  it('ADR 0050 : une dépendance introuvable ou un cycle ne donnent aucun avis excusable, et bloquent', () => {
    const broken = report({
      a: { severity: 'high', via: ['missing'] },
      b: { severity: 'high', via: ['c'] },
      c: { severity: 'high', via: ['b'] },
    })

    expect(blockingVulnerabilities(broken, excepted, '2026-12-03').map(({ name }) => name)).toEqual(
      ['a', 'b', 'c'],
    )
  })

  it('ADR 0050 : un avis hors de la base GitHub garde son adresse et n’est jamais excusé', () => {
    const elsewhere = report({
      x: {
        severity: 'high',
        via: [{ ...advisory(ADVISORY, 'high'), url: 'https://example.test/advisory' }],
      },
    })

    expect(blockingVulnerabilities(elsewhere, excepted, '2026-12-03')).toEqual([
      { name: 'x', severity: 'high', advisories: ['https://example.test/advisory'] },
    ])
  })

  it.each([
    ['un rapport illisible', 'pas du JSON'],
    ['un rapport d’un autre format', { auditReportVersion: 1, advisories: {} }],
    ['une gravité inconnue', report({ x: { severity: 'grave', via: [] } })],
  ])('ADR 0050 (échec fermé) : %s lève une erreur', (_name, candidate) => {
    expect(() => blockingVulnerabilities(candidate, excepted, '2026-12-03')).toThrow()
  })
})
