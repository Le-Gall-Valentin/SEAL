import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { StaleRevocationListError } from '@/entities/authority/@x/message'
import { DeferredOpening } from './openerSupport'
import { useOpeningRetry } from './useOpeningRetry'

function setup() {
  const runs: string[] = []
  let retries = 0
  const gate = {
    run: (key: string, action: () => void) => {
      runs.push(key)
      action()
    },
  }
  const retry = () => {
    retries += 1
  }
  return { gate, retry, runs, retries: () => retries }
}

describe('A10, ADR 0061 (décision 1) : relance des ouvertures en échec', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('une panne se retente après 2 s, par la garde d’activité', async () => {
    const { gate, retry, runs, retries } = setup()
    const { result } = await renderHook(() => useOpeningRetry(gate, 'fil', retry))

    result.current.failed(new Error('réseau'))
    vi.advanceTimersByTime(1_999)
    expect(retries()).toBe(0)
    vi.advanceTimersByTime(1)
    expect(retries()).toBe(1)
    expect(runs).toEqual(['fil'])
  })

  it('le délai double à chaque panne, jusqu’à 1 min, puis repart de 2 s après une ouverture réussie', async () => {
    const { gate, retry, retries } = setup()
    const { result } = await renderHook(() => useOpeningRetry(gate, 'fil', retry))
    const waits: number[] = []
    for (let failure = 0; failure < 7; failure++) {
      const before = retries()
      result.current.failed(new Error('réseau'))
      let waited = 0
      while (retries() === before) {
        vi.advanceTimersByTime(1_000)
        waited += 1_000
      }
      waits.push(waited)
    }
    expect(waits).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000])

    result.current.succeeded()
    result.current.failed(new Error('réseau'))
    vi.advanceTimersByTime(2_000)
    expect(retries()).toBe(8)
  })

  it('une seconde panne pendant l’attente ne programme pas une seconde relance', async () => {
    const { gate, retry, retries } = setup()
    const { result } = await renderHook(() => useOpeningRetry(gate, 'fil', retry))

    result.current.failed(new Error('réseau'))
    result.current.failed(new Error('réseau'))
    vi.advanceTimersByTime(10_000)
    expect(retries()).toBe(1)
  })

  it.each([
    ['un certificat à relire après une action', new DeferredOpening()],
    ['une liste de révocation périmée', new StaleRevocationListError()],
  ])('AUTH-52 : %s passe aussitôt par la garde d’activité, sans délai', async (_cas, error) => {
    const { gate, retry, runs, retries } = setup()
    const { result } = await renderHook(() => useOpeningRetry(gate, 'aperçus', retry))

    result.current.failed(error)
    expect(runs).toEqual(['aperçus'])
    expect(retries()).toBe(1)
  })

  it('démonté, une ouverture encore en cours ne programme plus rien', async () => {
    const { gate, retry, retries } = setup()
    const { result, unmount } = await renderHook(() => useOpeningRetry(gate, 'fil', retry))
    const { failed } = result.current

    await unmount()
    failed(new Error('réseau'))
    vi.advanceTimersByTime(60_000)
    expect(retries()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})
