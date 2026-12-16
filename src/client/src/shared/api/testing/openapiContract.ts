import { z } from 'zod'
import versioned from '../../../../../protocol/openapi.json'

/**
 * API-03, ADR 0057 (décision 12) : le contrat des réponses de /api/v1. Un schéma Zod des segments `api/` est converti
 * par `z.toJSONSchema`, puis comparé au schéma de `src/protocol/openapi.json`, générée par le serveur : chaque champ
 * lu par le client existe côté serveur, avec le même type ; un schéma strict exige en plus exactement les champs du
 * serveur. Un champ renommé ou retypé côté serveur fait échouer le test de la tranche.
 */
type Node = Readonly<Record<string, unknown>>

export interface OpenApiSpec {
  readonly components: { readonly schemas: Readonly<Record<string, Node>> }
}

const SPEC = z.object({
  components: z.object({ schemas: z.record(z.string(), z.record(z.string(), z.unknown())) }),
})

/** La spécification versionnée, vérifiée dans sa forme. */
export function openApiSpec(): OpenApiSpec {
  return SPEC.parse(versioned)
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nodes(value: unknown): readonly Node[] {
  return Array.isArray(value) ? value.filter(isNode) : []
}

/** Suit `$ref` (composants de la spécification, ou `$defs` du schéma Zod). */
function resolve(node: Node, root: Node, spec: OpenApiSpec): Node {
  const ref = node.$ref
  if (typeof ref !== 'string') {
    return node
  }
  const name = ref.split('/').at(-1) ?? ''
  const target = ref.startsWith('#/components/schemas/')
    ? spec.components.schemas[name]
    : isNode(root.$defs)
      ? root.$defs[name]
      : undefined
  return isNode(target) ? resolve(target, root, spec) : {}
}

/** Les variantes d'un nœud (anyOf, oneOf), ou le nœud lui-même. */
function variants(node: Node, root: Node, spec: OpenApiSpec): readonly Node[] {
  const resolved = resolve(node, root, spec)
  const alternatives = [...nodes(resolved.anyOf), ...nodes(resolved.oneOf)]
  return alternatives.length === 0
    ? [resolved]
    : alternatives.flatMap((alternative) => variants(alternative, root, spec))
}

/** Les sortes JSON d'un nœud, sans null ; integer vaut number. */
function kinds(node: Node, root: Node, spec: OpenApiSpec): ReadonlySet<string> {
  const found = new Set<string>()
  for (const variant of variants(node, root, spec)) {
    const type = variant.type
    for (const kind of Array.isArray(type) ? type : [type]) {
      if (typeof kind === 'string' && kind !== 'null') {
        found.add(kind === 'integer' ? 'number' : kind)
      }
    }
    if (type === undefined && isNode(variant.properties)) {
      found.add('object')
    }
    const values = Array.isArray(variant.enum)
      ? variant.enum
      : 'const' in variant
        ? [variant.const]
        : []
    for (const value of values) {
      if (value !== null) {
        found.add(typeof value)
      }
    }
  }
  return found
}

function properties(node: Node, root: Node, spec: OpenApiSpec): Readonly<Record<string, Node>> {
  const merged: Record<string, Node> = {}
  for (const variant of variants(node, root, spec)) {
    if (isNode(variant.properties)) {
      for (const [key, value] of Object.entries(variant.properties)) {
        if (isNode(value)) {
          merged[key] ??= value
        }
      }
    }
  }
  return merged
}

function strict(node: Node, root: Node, spec: OpenApiSpec): boolean {
  const objects = variants(node, root, spec).filter((variant) => isNode(variant.properties))
  return objects.length > 0 && objects.every((variant) => variant.additionalProperties === false)
}

function items(node: Node, root: Node, spec: OpenApiSpec): Node | undefined {
  return variants(node, root, spec)
    .map((variant) => variant.items)
    .find(isNode)
}

function compare(
  client: Node,
  server: Node,
  path: string,
  roots: { readonly client: Node; readonly spec: OpenApiSpec },
  found: string[],
): void {
  const { spec } = roots
  const clientKinds = kinds(client, roots.client, spec)
  const serverKinds = kinds(server, {}, spec)
  if (
    clientKinds.size > 0 &&
    serverKinds.size > 0 &&
    ![...clientKinds].some((kind) => serverKinds.has(kind))
  ) {
    found.push(
      `${path} : ${[...clientKinds].join('|')} côté client, ${[...serverKinds].join('|')} côté serveur`,
    )
    return
  }
  const clientFields = properties(client, roots.client, spec)
  const serverFields = properties(server, {}, spec)
  if (Object.keys(clientFields).length > 0 || Object.keys(serverFields).length > 0) {
    for (const [key, field] of Object.entries(clientFields)) {
      const counterpart = serverFields[key]
      if (counterpart === undefined) {
        found.push(`${path}.${key} : absent de la spécification`)
      } else {
        compare(field, counterpart, `${path}.${key}`, roots, found)
      }
    }
    if (strict(client, roots.client, spec)) {
      for (const key of Object.keys(serverFields)) {
        if (!(key in clientFields)) {
          found.push(`${path}.${key} : servi par le serveur, refusé par le schéma strict`)
        }
      }
    }
  }
  const clientItems = items(client, roots.client, spec)
  const serverItems = items(server, {}, spec)
  if (clientItems !== undefined && serverItems !== undefined) {
    compare(clientItems, serverItems, `${path}[]`, roots, found)
  }
}

/** Les écarts entre le schéma Zod d'une réponse et le composant `component` de la spécification ; vide s'il n'y en a pas. */
export function contractMismatches(
  schema: z.ZodType,
  component: string,
  spec: OpenApiSpec = openApiSpec(),
): readonly string[] {
  const server = spec.components.schemas[component]
  if (server === undefined) {
    return [`${component} : composant absent de la spécification`]
  }
  const client = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Node
  const found: string[] = []
  compare(client, server, component, { client, spec }, found)
  return found
}
