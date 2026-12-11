import { describe, expect, it } from 'vitest'
import type { GroupVerdict } from '@/entities/message'
import { targetReady } from './sendTarget'

const PENDING: GroupVerdict = { state: 'pending' }
const COMPROMISED: GroupVerdict = { state: 'compromised', reason: 'server_list' }

describe('features/send-message : cible lisible (GRP-12, ADR 0056 décision 31)', () => {
  it('GRP-12 : une directe est toujours lisible ; un groupe, dès que son journal n’est plus en vérification', () => {
    expect(targetReady('DIRECT', PENDING)).toBe(true)
    expect(targetReady('GROUP', PENDING)).toBe(false)
    expect(targetReady('GROUP', COMPROMISED)).toBe(true)
    expect(targetReady('GROUP', { state: 'key_changed', userId: 'u1' })).toBe(true)
  })
})
