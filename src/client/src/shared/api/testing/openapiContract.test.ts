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
    },
  },
}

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

  it('API-03 : la spécification versionnée se lit et décrit des composants', () => {
    expect(Object.keys(openApiSpec().components.schemas)).toContain('ConversationView')
  })
})
