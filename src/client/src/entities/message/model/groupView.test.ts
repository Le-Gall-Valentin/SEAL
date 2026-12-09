import { describe, expect, it } from 'vitest'
import type { Member } from '@/entities/conversation/@x/message'
import type { GroupState } from './groupChain'
import { matchesServerView } from './groupView'

const ALICE = '0192f7a1-ffff-7000-8000-00000000a11c'
const BOB = '0192f7a1-ffff-7000-8000-000000000b0b'
const CAROL = '0192f7a1-ffff-7000-8000-0000000ca201'

const state: GroupState = {
  conversationId: '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9',
  seq: 3,
  opHash: 'A'.repeat(43),
  arrivals: new Map([
    [ALICE, 1],
    [BOB, 1],
  ]),
  admin: ALICE,
  name: 'Ski',
}

function member(userId: string, role: Member['role']): Member {
  return { userId, username: userId.slice(-4), displayName: userId.slice(-4), role, deleted: false }
}

const view = { name: 'Ski', members: [member(BOB, 'MEMBER'), member(ALICE.toUpperCase(), 'ADMIN')] }

describe('GRP-13 : la vue du serveur doit redonner le journal signé (ADR 0051, décision 9)', () => {
  it('GRP-13 : mêmes membres, même administrateur, même nom, quel que soit l’ordre ou la casse', () => {
    expect(matchesServerView(state, view)).toBe(true)
  })

  it.each<[string, { name: string | null; members: readonly Member[] }]>([
    ['un membre fantôme', { ...view, members: [...view.members, member(CAROL, 'MEMBER')] }],
    ['un membre en moins', { ...view, members: [member(ALICE, 'ADMIN')] }],
    [
      'un autre administrateur',
      { ...view, members: [member(BOB, 'ADMIN'), member(ALICE, 'MEMBER')] },
    ],
    ['deux administrateurs', { ...view, members: [member(BOB, 'ADMIN'), member(ALICE, 'ADMIN')] }],
    ['un autre nom', { ...view, name: 'Autre' }],
  ])('GRP-13 : %s dans la vue du serveur rompt l’accord', (_name, other) => {
    expect(matchesServerView(state, other)).toBe(false)
  })
})
