import { describe, expect, it } from 'vitest'
import type { GroupState } from './groupChain'
import {
  judgeGroupRecipients,
  CLOCK_SKEW_MS,
  expectedRecipients,
  judgeClock,
  judgeRecipients,
  judgeSequence,
  sequenceVerdicts,
  statusOf,
} from './receptionRules'

const A = '0192f7a1-0000-7000-8000-00000000000a'
const B = '0192f7a1-0000-7000-8000-00000000000b'
const C = '0192f7a1-0000-7000-8000-00000000000c'

describe('entities/message : règles de réception (CDC 7.7)', () => {
  it('7.7 étape 8, ADR 0046 : destinataire de s si joinedSeq < s et, parti, s ≤ leftSeq', () => {
    const periods = [
      { userId: A, joinedSeq: 0, leftSeq: null },
      { userId: B, joinedSeq: 5, leftSeq: null },
      { userId: C, joinedSeq: 0, leftSeq: 3 },
    ]

    expect(expectedRecipients(periods, 3)).toEqual(new Set([A, C]))
    expect(expectedRecipients(periods, 5)).toEqual(new Set([A]))
    expect(expectedRecipients(periods, 6)).toEqual(new Set([A, B]))
  })

  it('ADR 0046 point 4 : un retour après départ ouvre une seconde période', () => {
    const periods = [
      { userId: A, joinedSeq: 0, leftSeq: null },
      { userId: B, joinedSeq: 0, leftSeq: 2 },
      { userId: B, joinedSeq: 4, leftSeq: null },
    ]

    expect(expectedRecipients(periods, 3)).toEqual(new Set([A]))
    expect(expectedRecipients(periods, 5)).toEqual(new Set([A, B]))
  })

  it('7.7 étape 8 : les destinataires égaux aux attendus passent, dans n’importe quel ordre', () => {
    const periods = [
      { userId: A, joinedSeq: 0, leftSeq: null },
      { userId: B, joinedSeq: 0, leftSeq: null },
    ]

    expect(judgeRecipients([B, A], periods, 10, 4)).toBe('ok')
    expect(judgeRecipients([A], periods, 10, 4)).toBe('recipients_mismatch')
    expect(judgeRecipients([A, B, C], periods, 10, 4)).toBe('recipients_mismatch')
  })

  it('ADR 0046 décision 10 : au-delà des périodes connues, un écart demande leur relecture (stale)', () => {
    const periods = [{ userId: A, joinedSeq: 0, leftSeq: null }]

    expect(judgeRecipients([A, B], periods, 4, 5)).toBe('stale')
    expect(judgeRecipients([A, B], periods, 5, 5)).toBe('recipients_mismatch')
    expect(judgeRecipients([A], periods, 4, 5)).toBe('ok')
  })

  it('7.7 étape 9 : replayed si senderSeq ne dépasse pas le précédent, gap s’il saute, rien sans précédent', () => {
    expect(judgeSequence(undefined, 9)).toBe('ok')
    expect(judgeSequence(3, 4)).toBe('ok')
    expect(judgeSequence(3, 3)).toBe('replayed')
    expect(judgeSequence(3, 2)).toBe('replayed')
    expect(judgeSequence(3, 5)).toBe('gap')
  })

  it('ADR 0047 point 1 : la séquence se juge contre le message précédent du même émetteur, par serverSeq', () => {
    const verdicts = sequenceVerdicts([
      { messageId: 'm3', serverSeq: 3, senderId: A, senderSeq: 2 },
      { messageId: 'm1', serverSeq: 1, senderId: A, senderSeq: 1 },
      { messageId: 'm2', serverSeq: 2, senderId: B, senderSeq: 7 },
      { messageId: 'm4', serverSeq: 4, senderId: A, senderSeq: 4 },
      { messageId: 'm5', serverSeq: 5, senderId: B, senderSeq: 7 },
    ])

    expect(Object.fromEntries(verdicts)).toEqual({
      m1: 'ok',
      m2: 'ok',
      m3: 'ok',
      m4: 'gap',
      m5: 'replayed',
    })
  })

  it('7.7 étape 10, ADR 0047 décision 10 : clock_skew à 5 minutes ou plus, dans les deux sens, comme le serveur', () => {
    expect(CLOCK_SKEW_MS).toBe(300_000)
    expect(judgeClock(1_000_000, 1_299_999)).toBe('ok')
    expect(judgeClock(1_000_000, 1_300_000)).toBe('clock_skew')
    expect(judgeClock(1_300_000, 1_000_000)).toBe('clock_skew')
  })

  it('7.7 : le premier écart dans l’ordre de 7.7 l’emporte', () => {
    const fine = {
      opened: 'verified',
      key: 'known',
      recipients: 'ok',
      sequence: 'ok',
      clock: 'ok',
    } as const

    expect(statusOf(fine)).toBe('verified')
    expect(statusOf({ ...fine, key: 'first' })).toBe('verified')
    expect(statusOf({ ...fine, opened: 'integrity_failed', key: 'changed' })).toBe(
      'integrity_failed',
    )
    expect(statusOf({ ...fine, key: 'changed', sequence: 'replayed' })).toBe('key_changed')
    expect(statusOf({ ...fine, opened: 'recipients_mismatch', sequence: 'gap' })).toBe(
      'recipients_mismatch',
    )
    expect(statusOf({ ...fine, recipients: 'recipients_mismatch' })).toBe('recipients_mismatch')
    expect(statusOf({ ...fine, recipients: 'stale', sequence: 'gap' })).toBe('pending')
    expect(statusOf({ ...fine, key: 'changed', recipients: 'stale' })).toBe('pending')
    expect(statusOf({ ...fine, sequence: 'waiting' })).toBe('pending')
    expect(statusOf({ ...fine, sequence: 'gap', clock: 'clock_skew' })).toBe('gap')
    expect(statusOf({ ...fine, clock: 'clock_skew' })).toBe('clock_skew')
  })

  it('7.7 étape 9, échec fermé : un message encore en attente entre deux messages d’un émetteur suspend le jugement (waiting, jamais ok)', () => {
    const loaded = [
      { messageId: 'm1', serverSeq: 1, senderId: A, senderSeq: 1 },
      { messageId: 'm3', serverSeq: 3, senderId: A, senderSeq: 3 },
    ]

    expect(sequenceVerdicts(loaded, [2]).get('m3')).toBe('waiting')
    expect(sequenceVerdicts(loaded, [4]).get('m3')).toBe('gap')
    expect(sequenceVerdicts(loaded).get('m3')).toBe('gap')
  })
})

describe('entities/message : destinataires d’un message de groupe (CDC 7.7 étape 8, GRP-12, ADR 0051)', () => {
  const ALICE = '0192f7a1-ffff-7000-8000-00000000a11c'
  const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
  const CAROL = '0192f7a1-ffff-7000-8000-0000000ca201'
  const state = (seq: number, members: readonly string[]): GroupState => ({
    conversationId: '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9',
    seq,
    opHash: 'A'.repeat(43),
    arrivals: new Map(members.map((member) => [member, 1])),
    admin: ALICE,
    name: 'Ski',
  })
  const history = [state(1, [ALICE, BOB]), state(2, [ALICE, BOB, CAROL])]

  it('GRP-12 : recipientIds égal aux membres du journal à groupSeq, quelle que soit la casse', () => {
    expect(judgeGroupRecipients([BOB, ALICE.toUpperCase()], history, 1)).toBe('ok')
    expect(judgeGroupRecipients([ALICE, BOB, CAROL], history, 2)).toBe('ok')
  })

  it('GRP-12 : un destinataire en trop ou en moins à groupSeq donne recipients_mismatch', () => {
    expect(judgeGroupRecipients([ALICE, BOB, CAROL], history, 1)).toBe('recipients_mismatch')
    expect(judgeGroupRecipients([ALICE, BOB], history, 2)).toBe('recipients_mismatch')
  })

  it('ADR 0051 (décision 9) : groupSeq 0 en groupe donne recipients_mismatch', () => {
    expect(judgeGroupRecipients([ALICE, BOB], history, 0)).toBe('recipients_mismatch')
  })

  it('ADR 0051 (décision 9) : un groupSeq au-delà du journal connu, ou un journal non vérifié, fait relire', () => {
    expect(judgeGroupRecipients([ALICE, BOB, CAROL], history, 3)).toBe('stale')
    expect(judgeGroupRecipients([ALICE, BOB], null, 1)).toBe('stale')
  })
})
