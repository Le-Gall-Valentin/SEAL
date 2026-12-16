import { afterEach, describe, expect, it, vi } from 'vitest'

describe('app : configuration de Zod (CDC 12.3, TRN-20, TRN-22, ADR 0057 décision 2)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('TRN-22 : un schéma construit et validé après la configuration ne passe jamais par new Function', async () => {
    let compiled = 0
    vi.stubGlobal(
      'Function',
      new Proxy(Function, {
        construct(target, args: unknown[]) {
          compiled += 1
          return Reflect.construct(target, args) as object
        },
      }),
    )
    await import('./zodConfig')
    const { z } = await import('zod')

    const schema = z.strictObject({ id: z.string(), count: z.number() })

    expect(schema.parse({ id: 'a', count: 1 })).toEqual({ id: 'a', count: 1 })
    expect(compiled).toBe(0)
    expect(z.config().jitless).toBe(true)
  })
})
