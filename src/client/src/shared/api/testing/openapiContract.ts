import { z } from 'zod'
import versioned from '../../../../../protocol/openapi.json'

/**
 * API-03, ADR 0057 (décisions 12 et 13) : le contrat des réponses de /api/v1. Un schéma Zod des segments `api/` est
 * converti par `z.toJSONSchema`, puis comparé au schéma de `src/protocol/openapi.json`, générée par le serveur :
 * - chaque champ lu par le client existe côté serveur ; un schéma strict exige en plus exactement les champs du serveur ;
 * - chaque type servi est accepté par le client (integer vaut number), chaque valeur d'une énumération servie aussi,
 *   et un format déclaré des deux côtés est le même ;
 * - les variantes d'une union (anyOf, oneOf) sont toutes comparées, champ par champ ; les références (`$ref` des
 *   composants, `$defs` du schéma Zod), les éléments des tableaux et les valeurs des dictionnaires sont suivis.
 * Limites :
 * - springdoc ne marque requis ni nullable aucun champ des vues, et ne déclare d'énumération que pour un type énuméré
 *   Java ; un champ client `z.null()` seul n'est donc pas comparé, et integer et number ne se distinguent pas ;
 * - les champs d'une union sont réunis : le contrôle strict porte sur leur réunion (springdoc ne dit pas quel champ va
 *   avec quelle variante), et un champ retypé dans une seule variante passe tant que le type servi reste accepté ;
 * - un client plus étroit qu'une énumération servie échoue, même avec `.catch()` : un client tolérant s'écrit
 *   `z.union([z.enum([...]), z.string()])` ;
 * - `allOf` n'est pas suivi (la spécification n'en contient aucun), ni la référence récursive `#` d'un schéma Zod
 *   récursif (aucun dans les segments `api/`) ; un type Zod non représentable devient `{}` et n'est pas contrôlé.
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

/** Les variantes utiles d'un nœud : celles qui admettent autre chose que null. */
function useful(node: Node, root: Node, spec: OpenApiSpec): readonly Node[] {
  return variants(node, root, spec).filter((variant) => {
    const type = variant.type
    return !(type === 'null' || ('const' in variant && variant.const === null))
  })
}

/** Les sortes JSON d'un nœud, sans null ; integer vaut number. */
function kinds(node: Node, root: Node, spec: OpenApiSpec): ReadonlySet<string> {
  const found = new Set<string>()
  for (const variant of useful(node, root, spec)) {
    const type = variant.type
    for (const kind of Array.isArray(type) ? type : [type]) {
      if (typeof kind === 'string' && kind !== 'null') {
        found.add(kind === 'integer' ? 'number' : kind)
      }
    }
    if (type === undefined && isNode(variant.properties)) {
      found.add('object')
    }
    for (const value of enumerated(variant) ?? []) {
      found.add(typeof value)
    }
  }
  return found
}

/** Les valeurs permises d'une variante (enum, const), sans null ; undefined si elle n'en déclare pas. */
function enumerated(variant: Node): readonly unknown[] | undefined {
  const values = Array.isArray(variant.enum)
    ? variant.enum
    : 'const' in variant
      ? [variant.const]
      : undefined
  return values?.filter((value) => value !== null)
}

/**
 * Ce que déclarent toutes les variantes utiles d'un nœud (valeurs permises, formats) ; undefined si l'une n'en déclare
 * pas, car le nœud admet alors toute valeur de sa sorte.
 */
function bounded(
  node: Node,
  root: Node,
  spec: OpenApiSpec,
  declared: (variant: Node) => readonly unknown[] | undefined,
): ReadonlySet<unknown> | undefined {
  const found = new Set<unknown>()
  const all = useful(node, root, spec)
  for (const variant of all) {
    const declaredValues = declared(variant)
    if (declaredValues === undefined) {
      return undefined
    }
    declaredValues.forEach((value) => found.add(value))
  }
  return all.length === 0 ? undefined : found
}

function format(variant: Node): readonly unknown[] | undefined {
  return typeof variant.format === 'string' ? [variant.format] : undefined
}

/** Les champs d'un nœud, ceux de toutes ses variantes : un champ porté par plusieurs variantes devient leur union. */
function properties(node: Node, root: Node, spec: OpenApiSpec): Readonly<Record<string, Node>> {
  const fields: Record<string, Node[]> = {}
  for (const variant of variants(node, root, spec)) {
    if (isNode(variant.properties)) {
      for (const [key, value] of Object.entries(variant.properties)) {
        if (isNode(value)) {
          ;(fields[key] ??= []).push(value)
        }
      }
    }
  }
  return Object.fromEntries(
    Object.entries(fields).map(([key, all]): [string, Node] => {
      const [only, ...others] = all
      return [key, only !== undefined && others.length === 0 ? only : { anyOf: all }]
    }),
  )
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

function values(node: Node, root: Node, spec: OpenApiSpec): Node | undefined {
  return variants(node, root, spec)
    .map((variant) => variant.additionalProperties)
    .find(isNode)
}

type Roots = { readonly client: Node; readonly spec: OpenApiSpec }

/** Chaque sorte servie est acceptée par le client ; sinon l'écart est relevé et la comparaison s'arrête là. */
function kindsAccepted(
  client: Node,
  server: Node,
  path: string,
  roots: Roots,
  found: string[],
): boolean {
  const clientKinds = kinds(client, roots.client, roots.spec)
  const serverKinds = kinds(server, {}, roots.spec)
  if (
    clientKinds.size > 0 &&
    serverKinds.size > 0 &&
    ![...serverKinds].every((kind) => clientKinds.has(kind))
  ) {
    found.push(
      `${path} : ${[...clientKinds].join('|')} côté client, ${[...serverKinds].join('|')} côté serveur`,
    )
    return false
  }
  return true
}

/** Quand les deux côtés en déclarent, chaque valeur (ou format) servie est attendue par le client. */
function servedAccepted(
  client: Node,
  server: Node,
  roots: Roots,
  declared: (variant: Node) => readonly unknown[] | undefined,
  refused: (served: unknown, expected: ReadonlySet<unknown>) => void,
): void {
  const expected = bounded(client, roots.client, roots.spec, declared)
  const served = bounded(server, {}, roots.spec, declared)
  if (expected !== undefined && served !== undefined) {
    for (const value of served) {
      if (!expected.has(value)) {
        refused(value, expected)
      }
    }
  }
}

function compare(client: Node, server: Node, path: string, roots: Roots, found: string[]): void {
  const { spec } = roots
  if (!kindsAccepted(client, server, path, roots, found)) {
    return
  }
  servedAccepted(client, server, roots, enumerated, (value) => {
    found.push(`${path} : valeur ${String(value)} servie, refusée par le client`)
  })
  servedAccepted(client, server, roots, format, (servedFormat, expected) => {
    found.push(
      `${path} : format ${String(servedFormat)} servi, ${[...expected].map(String).join('|')} attendu par le client`,
    )
  })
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
  const clientValues = values(client, roots.client, spec)
  const serverValues = values(server, {}, spec)
  if (clientValues !== undefined && serverValues !== undefined) {
    compare(clientValues, serverValues, `${path}{}`, roots, found)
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
  const client: unknown = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })
  if (!isNode(client)) {
    throw new Error(`${component} : le schéma Zod ne se convertit pas en objet JSON Schema`)
  }
  const found: string[] = []
  compare(client, server, component, { client, spec }, found)
  return found
}
