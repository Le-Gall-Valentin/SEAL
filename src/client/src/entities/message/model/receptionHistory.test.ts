import { describe, expect, it } from 'vitest'
import type { GroupState } from './groupChain'
import { receptionHistory } from './useGroupJournal'

const state = (seq: number): GroupState => ({
  conversationId: '01a1b358-2220-70a1-a2a3-a4a5a6a7a8a9',
  seq,
  opHash: String(seq).repeat(43).slice(0, 43),
  arrivals: new Map([['0192f7a1-ffff-7000-8000-00000000a11c', 1]]),
  admin: '0192f7a1-ffff-7000-8000-00000000a11c',
  name: 'Ski',
})

describe('entities/message : historique de l’étape 8 en groupe (7.7, ADR 0053 décision 2)', () => {
  it('ADR 0053 décision 2 : vérifié, en relecture ou face à une liste différente, le journal cru juge ; sinon rien', () => {
    const history = [state(1), state(2)]

    expect(receptionHistory({ state: 'verified', group: state(2), history })).toBe(history)
    expect(receptionHistory({ state: 'pending', history })).toBe(history)
    expect(receptionHistory({ state: 'compromised', reason: 'server_list', history })).toBe(history)
    expect(receptionHistory({ state: 'pending' })).toBeNull()
    expect(receptionHistory({ state: 'key_changed', userId: 'u' })).toBeNull()
    expect(receptionHistory({ state: 'compromised', reason: 'signature' })).toBeNull()
  })
})
