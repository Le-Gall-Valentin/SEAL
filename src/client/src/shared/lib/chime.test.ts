import { afterEach, describe, expect, it, vi } from 'vitest'

describe('shared/lib : signal sonore (ACC-05, ADR 0056)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('ACC-05 : un oscillateur bref, sans fichier ni ressource tierce', async () => {
    const start = vi.fn()
    const resume = vi.fn(() => Promise.resolve())
    const stop = vi.fn()
    const ramp = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }
    const node = { connect: vi.fn((next: unknown) => next) }
    class FakeContext {
      currentTime = 2
      destination = {}
      resume = resume
      createOscillator() {
        return { ...node, frequency: { value: 0 }, start, stop }
      }
      createGain() {
        return { ...node, gain: ramp }
      }
    }
    vi.stubGlobal('AudioContext', FakeContext)
    const { playChime } = await import('./chime')

    playChime()

    // Autoplay : un contexte créé hors d'un geste naît suspendu.
    expect(resume).toHaveBeenCalledTimes(1)
    expect(start).toHaveBeenCalledWith(2)
    expect(stop).toHaveBeenCalledExactlyOnceWith(expect.closeTo(2.2, 5))
  })

  it('A10 : sans Web Audio, rien ne casse', async () => {
    vi.stubGlobal('AudioContext', undefined)
    const { playChime } = await import('./chime')

    expect(() => {
      playChime()
    }).not.toThrow()
  })
})
