import { describe, expect, it } from 'vitest'
import {
  enqueue,
  failQueued,
  hasWaiting,
  isOffline,
  type QueuedMessage,
  settle,
  shownIn,
  waitingConversations,
  waitingIn,
} from './offlineQueue'

const A = '0193a1b2-0000-7000-8000-0000000000aa'
const B = '0193a1b2-0000-7000-8000-0000000000bb'

describe('features/send-message : file hors ligne (MSG-10, ADR 0056 décision 8)', () => {
  it('MSG-10 : les messages attendent dans l’ordre, par conversation, sans messageId', () => {
    let queue: readonly QueuedMessage[] = []
    queue = enqueue(queue, 'q1', A.toUpperCase(), 'Un')
    queue = enqueue(queue, 'q2', B, 'Deux')
    queue = enqueue(queue, 'q3', A, 'Trois')

    expect(waitingIn(queue, A).map((item) => item.body)).toEqual(['Un', 'Trois'])
    expect(waitingConversations(queue)).toEqual([A, B])
    expect(hasWaiting(queue)).toBe(true)
    expect(Object.keys(queue[0] ?? {}).sort()).toEqual([
      'body',
      'conversationId',
      'failure',
      'localId',
    ])
  })

  it('MSG-10 : un envoi accusé quitte la file ; un refus reste montré, en échec, sans reprise', () => {
    let queue = enqueue(enqueue([], 'q1', A, 'Un'), 'q2', A, 'Deux')
    queue = failQueued(queue, 'q1', { ok: false, reason: 'not_friends' })
    expect(waitingIn(queue, A).map((item) => item.localId)).toEqual(['q2'])
    expect(shownIn(queue, A).map((item) => item.localId)).toEqual(['q1', 'q2'])

    queue = settle(queue, 'q2')
    expect(hasWaiting(queue)).toBe(false)
    expect(waitingConversations(queue)).toEqual([])
    expect(shownIn(queue, A)).toEqual([
      {
        localId: 'q1',
        conversationId: A,
        body: 'Un',
        failure: { ok: false, reason: 'not_friends' },
      },
    ])
  })

  it('MSG-10 : hors ligne, le navigateur l’est ou la connexion temps réel est coupée', () => {
    expect(isOffline(false, 'live')).toBe(true)
    expect(isOffline(true, 'cut')).toBe(true)
    expect(isOffline(true, 'live')).toBe(false)
    expect(isOffline(true, 'restored')).toBe(false)
  })
})
