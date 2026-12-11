import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import './zodConfig'

describe('app : configuration de Zod (TRN-21, TRN-22, ADR 0057 décision 2)', () => {
  it('TRN-22 : Zod ne compile rien par new Function (jitless), donc ne sonde jamais eval sous la CSP', () => {
    expect(z.config().jitless).toBe(true)
  })
})
