import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { contractMismatches, type OpenApiSpec, openApiSpec } from './openapiContract'

const SPEC: OpenApiSpec = {
  components: {
    schemas: {
      View: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          count: { type: 'integer', format: 'int64' },
          tags: { type: 'array', items: { type: 'string' } },
          owner: { $ref: '#/components/schemas/Owner' },
        },
      },
      Owner: { type: 'object', properties: { name: { type: 'string' } } },
      Conversation: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['DIRECT', 'GROUP'] },
          name: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Settings: {
        type: 'object',
        properties: {
          policy: { type: 'string', enum: ['EVERYONE', 'NOBODY'] },
          labels: { type: 'object', additionalProperties: { type: 'string' } },
        },
      },
      Pages: {
        oneOf: [
          { $ref: '#/components/schemas/Owner' },
          { type: 'object', properties: { next: { type: 'string', format: 'uuid' } } },
        ],
      },
    },
  },
}

const DIRECT = z.strictObject({
  type: z.literal('DIRECT'),
  name: z.null(),
  createdAt: z.iso.datetime(),
})
const GROUP = z.strictObject({
  type: z.literal('GROUP'),
  name: z.string(),
  createdAt: z.iso.datetime(),
})
const CONVERSATION = z.discriminatedUnion('type', [DIRECT, GROUP])

describe('shared/api : contrat OpenAPI (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : un schéma conforme ne relève aucun écart, références et nullables compris', () => {
    const schema = z.strictObject({
      id: z.uuid(),
      count: z.number().int(),
      tags: z.array(z.string()),
      owner: z.strictObject({ name: z.string() }).nullable(),
    })
    expect(contractMismatches(schema, 'View', SPEC)).toEqual([])
  })

  it('API-03 : un champ renommé, retypé ou absent, et un champ servi que le schéma strict refuserait, sont relevés', () => {
    const schema = z.strictObject({
      identifier: z.uuid(),
      count: z.string(),
      tags: z.array(z.number()),
      owner: z.strictObject({ name: z.string(), age: z.number() }),
    })
    expect(contractMismatches(schema, 'View', SPEC)).toEqual([
      'View.identifier : absent de la spécification',
      'View.count : string côté client, number côté serveur',
      'View.tags[] : number côté client, string côté serveur',
      'View.owner.age : absent de la spécification',
      'View.id : servi par le serveur, refusé par le schéma strict',
    ])
  })

  it('API-03 : un schéma non strict tolère les champs du serveur qu’il ne lit pas ; un composant inconnu est relevé', () => {
    expect(contractMismatches(z.object({ id: z.uuid() }), 'View', SPEC)).toEqual([])
    expect(contractMismatches(z.object({}), 'Inconnu', SPEC)).toEqual([
      'Inconnu : composant absent de la spécification',
    ])
  })

  it('API-03 : chaque variante d’une union est comparée, pas seulement la première', () => {
    expect(contractMismatches(CONVERSATION, 'Conversation', SPEC)).toEqual([])
    const retyped = z.discriminatedUnion('type', [DIRECT, GROUP.extend({ name: z.number() })])
    expect(contractMismatches(retyped, 'Conversation', SPEC)).toEqual([
      'Conversation.name : number côté client, string côté serveur',
    ])
  })

  it('API-03 : chaque valeur d’une énumération servie est acceptée par le client', () => {
    const settings = z.object({ policy: z.enum(['EVERYONE', 'NOBODY']) })
    expect(contractMismatches(settings, 'Settings', SPEC)).toEqual([])
    expect(
      contractMismatches(z.object({ policy: z.enum(['ALL', 'NOBODY']) }), 'Settings', SPEC),
    ).toEqual(['Settings.policy : valeur EVERYONE servie, refusée par le client'])
    const narrowed = z.discriminatedUnion('type', [DIRECT])
    expect(contractMismatches(narrowed, 'Conversation', SPEC)).toEqual([
      'Conversation.type : valeur GROUP servie, refusée par le client',
    ])
  })

  it('API-03 : un format déclaré des deux côtés doit être le même', () => {
    const wrong = z.object({ createdAt: z.uuid() })
    expect(contractMismatches(wrong, 'Conversation', SPEC)).toEqual([
      'Conversation.createdAt : format date-time servi, uuid attendu par le client',
    ])
    expect(contractMismatches(z.object({ createdAt: z.string() }), 'Conversation', SPEC)).toEqual(
      [],
    )
  })

  it('API-03 : valeurs d’un dictionnaire, oneOf du serveur et $defs du client sont suivis', () => {
    expect(
      contractMismatches(z.object({ labels: z.record(z.string(), z.number()) }), 'Settings', SPEC),
    ).toEqual(['Settings.labels{} : number côté client, string côté serveur'])
    expect(contractMismatches(z.object({ next: z.uuid() }), 'Pages', SPEC)).toEqual([])
    expect(contractMismatches(z.object({ next: z.number() }), 'Pages', SPEC)).toEqual([
      'Pages.next : number côté client, string côté serveur',
    ])
    const owner = z.strictObject({ name: z.number() }).meta({ id: 'OwnerDef' })
    expect(contractMismatches(z.object({ owner }), 'View', SPEC)).toEqual([
      'View.owner.name : number côté client, string côté serveur',
    ])
  })

  it('API-03 : la spécification versionnée se lit et décrit des composants', () => {
    expect(Object.keys(openApiSpec().components.schemas)).toContain('ConversationView')
  })
})
