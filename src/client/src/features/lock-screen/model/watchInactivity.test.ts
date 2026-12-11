import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchInactivity } from './watchInactivity'

const MINUTE = 60_000

describe('features/lock-screen : inactivité (ACC-05, ADR 0056 décision 4)', () => {
  let page: EventTarget
  let visibility: EventTarget
  let clock: number
  const onIdle = vi.fn<() => void>()

  function watch(delayMs = MINUTE) {
    return watchInactivity({ delayMs, onIdle, events: page, visibility, now: () => clock })
  }
  function advance(ms: number) {
    clock += ms
    vi.advanceTimersByTime(ms)
  }

  beforeEach(() => {
    vi.useFakeTimers()
    page = new EventTarget()
    visibility = new EventTarget()
    clock = 0
    onIdle.mockReset()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('ACC-05 : sans saisie, clic ni touche pendant le délai, verrouille une fois', () => {
    watch()

    advance(MINUTE - 1)
    expect(onIdle).not.toHaveBeenCalled()
    advance(1)
    advance(5 * MINUTE)
    expect(onIdle).toHaveBeenCalledOnce()
  })

  it.each(['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'])(
    'ACC-05 : « %s » repousse le délai',
    (type) => {
      watch()

      advance(30_000)
      page.dispatchEvent(new Event(type))
      advance(MINUTE - 1)
      expect(onIdle).not.toHaveBeenCalled()
      advance(1)
      expect(onIdle).toHaveBeenCalledOnce()
    },
  )

  it('ACC-05 : de retour sur l’onglet après le délai (minuteries ralenties en arrière-plan), verrouille aussitôt', () => {
    watch(15 * MINUTE)

    clock += 20 * MINUTE
    visibility.dispatchEvent(new Event('visibilitychange'))

    expect(onIdle).toHaveBeenCalledOnce()
  })

  it('ACC-05 : revenir sur l’onglet ne compte pas comme une action', () => {
    watch()

    advance(30_000)
    visibility.dispatchEvent(new Event('visibilitychange'))
    advance(30_000)

    expect(onIdle).toHaveBeenCalledOnce()
  })

  it('ACC-05 : arrêté, plus rien n’est écouté ni programmé', () => {
    const stop = watch()

    stop()
    advance(10 * MINUTE)
    visibility.dispatchEvent(new Event('visibilitychange'))

    expect(onIdle).not.toHaveBeenCalled()
  })
})
