import { describe, expect, it } from 'vitest'
import type { ContactKey } from '@/entities/contact'
import { pillContact } from './pillContact'

const BOB = 'bob'
const CAROL = 'carol'
const DAN = 'dan'
const IK = new Uint8Array(32)

function keys(entries: Record<string, ContactKey['status']>): ReadonlyMap<string, ContactKey> {
  return new Map(
    Object.entries(entries).map(([userId, status]) => [userId, { status, ikPublic: IK }]),
  )
}

describe('KEY-52, ADR 0054 (décision 6) : le contact que montre la pastille de clé', () => {
  it('KEY-52 : en directe, le contact, quel que soit l’état de sa clé', () => {
    expect(pillContact(true, [BOB], keys({ [BOB]: 'verified' }))).toEqual({
      userId: BOB,
      key: { status: 'verified', ikPublic: IK },
    })
  })

  it('KEY-52, échec fermé : en directe, sans clé connue du contact, aucune pastille', () => {
    expect(pillContact(true, [BOB], keys({}))).toBeUndefined()
  })

  it('KEY-51 : en groupe, le premier membre, dans l’ordre donné, dont une nouvelle clé attend', () => {
    const shown = pillContact(
      false,
      [BOB, CAROL, DAN],
      keys({ [BOB]: 'verified', [CAROL]: 'changed', [DAN]: 'changed' }),
    )

    expect(shown?.userId).toBe(CAROL)
  })

  it('KEY-52 : en groupe, sans clé modifiée, aucune pastille', () => {
    expect(
      pillContact(false, [BOB, CAROL], keys({ [BOB]: 'unverified', [CAROL]: 'verified' })),
    ).toBeUndefined()
  })
})
