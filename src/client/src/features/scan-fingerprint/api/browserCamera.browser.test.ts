import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserCamera } from './browserCamera'

describe('features/scan-fingerprint : caméra du navigateur (KEY-53, ADR 0059 décision 4)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('KEY-53 : vidéo seule, caméra arrière de préférence', async () => {
    const stream = new MediaStream()
    const getUserMedia = vi.fn(() => Promise.resolve(stream))
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })

    await expect(browserCamera.open()).resolves.toBe(stream)
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: 'environment' },
      audio: false,
    })
  })

  it('A10 : sans mediaDevices (contexte non sécurisé), l’appareil est traité comme sans caméra', async () => {
    vi.stubGlobal('navigator', {})

    await expect(browserCamera.open()).rejects.toMatchObject({ name: 'NotFoundError' })
  })

  it('A10 : un refus de getUserMedia remonte tel quel', async () => {
    const refusal = new DOMException('refus', 'NotAllowedError')
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => Promise.reject(refusal) } })

    await expect(browserCamera.open()).rejects.toBe(refusal)
  })
})
