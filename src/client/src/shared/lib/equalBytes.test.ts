import { describe, expect, it } from 'vitest'
import { equalBytes } from './equalBytes'

describe('equalBytes', () => {
  it('KEY-51 : deux clés de mêmes octets sont égales', () => {
    expect(equalBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 3))).toBe(true)
  })

  it('KEY-51 : un octet différent ou une longueur différente les distingue', () => {
    expect(equalBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 4))).toBe(false)
    expect(equalBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 0))).toBe(false)
  })
})
