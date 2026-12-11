import { describe, expect, it } from 'vitest'
import { parseServerFrame } from './frames'

const UUID = '0192f7a1-0000-7000-8000-000000000001'

describe('shared/ws : lecture stricte des trames du serveur (TRN-14)', () => {
  it('TRN-14 : ack, error et pong se lisent comme des réponses', () => {
    expect(parseServerFrame(JSON.stringify({ type: 'ack', id: 'c1', payload: { n: 1 } }))).toEqual({
      kind: 'reply',
      id: 'c1',
      type: 'ack',
      outcome: { ok: true, payload: { n: 1 } },
    })
    expect(
      parseServerFrame(
        JSON.stringify({
          type: 'error',
          id: 'c2',
          payload: { code: 'RATE_LIMITED', retryAfter: 3 },
        }),
      ),
    ).toEqual({
      kind: 'reply',
      id: 'c2',
      type: 'error',
      outcome: { ok: false, code: 'RATE_LIMITED', retryAfterSeconds: 3 },
    })
    expect(parseServerFrame(JSON.stringify({ type: 'pong', id: 'c3', payload: {} }))).toEqual({
      kind: 'reply',
      id: 'c3',
      type: 'pong',
      outcome: { ok: true, payload: {} },
    })
  })

  it('FRD-04, CNV-04 : les événements connus se lisent avec leur charge', () => {
    expect(
      parseServerFrame(
        JSON.stringify({ type: 'friend.request', id: 's1', payload: { requestId: UUID } }),
      ),
    ).toEqual({ kind: 'event', event: { type: 'friend.request', requestId: UUID } })
    expect(
      parseServerFrame(
        JSON.stringify({ type: 'friend.update', id: 's2', payload: { userId: UUID } }),
      ),
    ).toEqual({ kind: 'event', event: { type: 'friend.update', userId: UUID } })
    expect(
      parseServerFrame(
        JSON.stringify({ type: 'conv.update', id: 's3', payload: { conversationId: UUID } }),
      ),
    ).toEqual({ kind: 'event', event: { type: 'conv.update', conversationId: UUID } })
    expect(
      parseServerFrame(JSON.stringify({ type: 'session.revoked', id: 's4', payload: {} })),
    ).toEqual({
      kind: 'event',
      event: { type: 'session.revoked' },
    })
  })

  it.each([
    ['du texte', 'pas du JSON'],
    ['un tableau', '[]'],
    ['un champ en trop', JSON.stringify({ type: 'pong', id: 'c', payload: {}, extra: 1 })],
    ['un id invalide', JSON.stringify({ type: 'pong', id: 'a b', payload: {} })],
    ['un type inconnu', JSON.stringify({ type: 'msg.new', id: 's', payload: {} })],
    [
      'une charge hors schéma',
      JSON.stringify({ type: 'friend.request', id: 's', payload: { requestId: 'x' } }),
    ],
    [
      'une charge à champ en trop',
      JSON.stringify({
        type: 'conv.update',
        id: 's',
        payload: { conversationId: UUID, name: 'x' },
      }),
    ],
    ['une erreur sans code', JSON.stringify({ type: 'error', id: 'c', payload: {} })],
  ])('A10 : %s est ignoré (échec fermé)', (_, text) => {
    expect(parseServerFrame(text)).toBeNull()
  })

  it('TRN-14, ADR 0044 : msg.ack est la réponse de msg.send, sa charge rendue telle quelle', () => {
    const payload = { messageId: UUID, serverSeq: 7, serverReceivedAt: '2026-11-29T10:00:00.123Z' }

    expect(parseServerFrame(JSON.stringify({ type: 'msg.ack', id: 'm-1', payload }))).toEqual({
      kind: 'reply',
      id: 'm-1',
      type: 'msg.ack',
      outcome: { ok: true, payload },
    })
  })

  const relayed = {
    conversationId: UUID,
    serverSeq: 3,
    serverReceivedAt: '2026-11-29T10:00:00.123Z',
    envelope: { v: 1, messageId: UUID },
  }

  it('MSG-27, ADR 0046 : msg.new porte le message, date en millisecondes, enveloppe opaque', () => {
    expect(
      parseServerFrame(JSON.stringify({ type: 'msg.new', id: 's5', payload: relayed })),
    ).toEqual({
      kind: 'event',
      event: {
        type: 'msg.new',
        conversationId: UUID,
        serverSeq: 3,
        serverReceivedAt: Date.parse('2026-11-29T10:00:00.123Z'),
        envelope: { v: 1, messageId: UUID },
      },
    })
  })

  it('NR-03, ADR 0049 : msg.new transmet le jeton d’horodatage, opaque', () => {
    const token = { messageId: UUID, signature: 'jeton' }

    expect(
      parseServerFrame(
        JSON.stringify({
          type: 'msg.new',
          id: 's7',
          payload: { ...relayed, timestampToken: token },
        }),
      ),
    ).toMatchObject({ kind: 'event', event: { type: 'msg.new', timestampToken: token } })
  })

  it('NR-05, ADR 0049 : receipt.new porte de 1 à 50 accusés, opaques ici', () => {
    const receipt = { kind: 2, messageId: UUID }

    expect(
      parseServerFrame(
        JSON.stringify({ type: 'receipt.new', id: 's8', payload: { receipts: [receipt] } }),
      ),
    ).toEqual({ kind: 'event', event: { type: 'receipt.new', receipts: [receipt] } })
    expect(
      parseServerFrame(
        JSON.stringify({ type: 'receipt.new', id: 's9', payload: { receipts: [] } }),
      ),
    ).toBeNull()
  })

  it('GRP-10, ADR 0051 : group.op porte une opération du journal, opaque ici', () => {
    const op = { conversationId: UUID, seq: 2, type: 2 }

    expect(parseServerFrame(JSON.stringify({ type: 'group.op', id: 's10', payload: op }))).toEqual({
      kind: 'event',
      event: { type: 'group.op', op },
    })
  })

  it('CNV-09, ADR 0056 (décision 7) : typing porte la conversation et l’auteur ; un champ en plus la fait ignorer', () => {
    const OTHER = '0192f7a1-0000-7000-8000-000000000002'
    expect(
      parseServerFrame(
        JSON.stringify({
          type: 'typing',
          id: 's9',
          payload: { conversationId: UUID, userId: OTHER },
        }),
      ),
    ).toEqual({ kind: 'event', event: { type: 'typing', conversationId: UUID, userId: OTHER } })
    expect(
      parseServerFrame(
        JSON.stringify({
          type: 'typing',
          id: 's9',
          payload: { conversationId: UUID, userId: OTHER, text: 'Bonjour' },
        }),
      ),
    ).toBeNull()
    expect(
      parseServerFrame(
        JSON.stringify({ type: 'typing', id: 's9', payload: { conversationId: UUID } }),
      ),
    ).toBeNull()
  })

  it('KEY-34, ADR 0046 : key.changed porte le titulaire', () => {
    expect(
      parseServerFrame(
        JSON.stringify({ type: 'key.changed', id: 's6', payload: { userId: UUID } }),
      ),
    ).toEqual({ kind: 'event', event: { type: 'key.changed', userId: UUID } })
  })

  it.each([
    ['un champ en trop', { ...relayed, extra: 1 }],
    ['un serverSeq de 0', { ...relayed, serverSeq: 0 }],
    ['une date illisible', { ...relayed, serverReceivedAt: 'hier' }],
    ['une enveloppe qui n’est pas un objet', { ...relayed, envelope: 'x' }],
    ['une conversation mal formée', { ...relayed, conversationId: 'x' }],
  ])('A10 : msg.new avec %s est ignoré', (_cas, payload) => {
    expect(parseServerFrame(JSON.stringify({ type: 'msg.new', id: 's7', payload }))).toBeNull()
  })
})
