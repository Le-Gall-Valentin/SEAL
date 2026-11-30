import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from 'vitest-browser-react'
import { useMountedActivityGate } from './useMountedActivityGate'

describe('shared/lib : garde d’activité comptée au montage (AUTH-52)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('AUTH-52 : monté juste après un geste de l’utilisateur, l’écran compte comme une action', async () => {
    window.dispatchEvent(new PointerEvent('pointerdown'))

    const { result } = await renderHook(() => useMountedActivityGate())

    await expect.poll(() => result.current.recent()).toBe(true)
  })

  it('AUTH-52 : sans geste, remonté longtemps après le chargement de la page, il ne compte pas comme une action', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_000)

    const { result } = await renderHook(() => useMountedActivityGate())
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(result.current.recent()).toBe(false)
  })

  it('AUTH-52 : remonté par le serveur longtemps après le dernier geste, il ne compte pas comme une action', async () => {
    window.dispatchEvent(new PointerEvent('pointerdown'))
    const later = Date.now() + 120_000
    vi.spyOn(Date, 'now').mockReturnValue(later)

    const { result } = await renderHook(() => useMountedActivityGate())
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(result.current.recent()).toBe(false)
  })
})
