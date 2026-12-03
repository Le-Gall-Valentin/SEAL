import { describe, expect, it } from 'vitest'
import { markOf } from './receiptMarks'

const ME = '0192f7a1-0000-7000-8000-0000000000a1'
const BOB = '0192f7a1-0000-7000-8000-0000000000b1'
const CAROL = '0192f7a1-0000-7000-8000-0000000000c1'

describe('entities/message : « Distribué » et « Lu » (NR-04, ADR 0049 décision 13, maquette Conv-Ordinateur)', () => {
  it('NR-04 : « Distribué » quand chaque destinataire a un accusé vérifié, « Lu » quand chacun a un READ', () => {
    expect(markOf([ME, BOB, CAROL], ME, [{ recipientId: BOB, kind: 1 }])).toBeNull()
    expect(
      markOf([ME, BOB, CAROL], ME, [
        { recipientId: BOB, kind: 1 },
        { recipientId: CAROL, kind: 2 },
      ]),
    ).toBe('delivered')
    expect(
      markOf([ME, BOB, CAROL], ME, [
        { recipientId: BOB, kind: 2 },
        { recipientId: CAROL, kind: 2 },
      ]),
    ).toBe('read')
  })

  it('NR-04 : l’accusé d’un compte qui n’est pas destinataire, ou le sien, ne compte pas', () => {
    expect(markOf([ME, BOB], ME, [{ recipientId: CAROL, kind: 2 }])).toBeNull()
    expect(markOf([ME], ME, [{ recipientId: ME, kind: 2 }])).toBeNull()
  })
})
