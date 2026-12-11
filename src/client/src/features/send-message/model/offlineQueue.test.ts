import { describe, expect, it } from 'vitest'
import {
  discard,
  enqueue,
  failedIn,
  failQueued,
  hasWaiting,
  isOffline,
  type QueuedMessage,
  settle,
  showsOfflineNotice,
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

  it('ADR 0056 (décision 26) : « Hors ligne » si le navigateur l’est, ou si la connexion est coupée avec un message en attente', () => {
    expect(showsOfflineNotice(false, 'live', false)).toBe(true)
    expect(showsOfflineNotice(true, 'cut', true)).toBe(true)
    // Coupure sans file : « Reconnexion… » ; en ligne, une file qui attend sa prochaine tentative : aucun bandeau.
    expect(showsOfflineNotice(true, 'cut', false)).toBe(false)
    expect(showsOfflineNotice(true, 'live', true)).toBe(false)
    expect(showsOfflineNotice(true, 'restored', true)).toBe(false)
  })

  it('ADR 0056 (décision 27) : le premier refus d’une conversation se reprend dans le composeur, puis quitte la file', () => {
    let queue = enqueue(enqueue(enqueue([], 'q1', A, 'Un'), 'q2', B, 'Deux'), 'q3', A, 'Trois')
    expect(failedIn(queue, A)).toBeUndefined()
    queue = failQueued(queue, 'q3', { ok: false, reason: 'not_friends' })
    queue = failQueued(queue, 'q2', { ok: false, reason: 'not_friends' })

    expect(failedIn(queue, A.toUpperCase())?.localId).toBe('q3')
    queue = discard(queue, 'q3')
    expect(failedIn(queue, A)).toBeUndefined()
    expect(queue.map((item) => item.localId)).toEqual(['q1', 'q2'])
  })
})
