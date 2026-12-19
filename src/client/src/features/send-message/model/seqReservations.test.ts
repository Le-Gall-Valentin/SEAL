import { describe, expect, it } from 'vitest'
import { createSeqReservations } from './seqReservations'
import type { SendTarget } from './sendMessage'

const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const OTHER = '0193a1b2-0000-7000-8000-0000000000dd'

function target(id: string, lastSenderSeq: number | null): SendTarget {
  return { id, type: 'DIRECT', memberIds: [], lastSenderSeq, groupSeq: 0 }
}

describe('features/send-message : réservation du senderSeq (CDC 7.5 étape 3, ADR 0046 décision 3)', () => {
  it('7.5 étape 3 : le premier numéro suit le dernier de la vue ; sans précédent, 1', () => {
    const seqs = createSeqReservations()

    expect(seqs.reserve(target(CONV, 4))).toBe(5)
    expect(seqs.reserve(target(OTHER, null))).toBe(1)
  })

  it('ADR 0046 décision 3, A06 : deux réservations de suite reçoivent deux numéros distincts', () => {
    const seqs = createSeqReservations()

    expect(seqs.reserve(target(CONV, 4))).toBe(5)
    expect(seqs.reserve(target(CONV, 4))).toBe(6)
  })

  it('ADR 0046 décision 3 : une vue plus avancée (autre appareil) l’emporte sur la réservation locale', () => {
    const seqs = createSeqReservations()
    seqs.reserve(target(CONV, 4))

    expect(seqs.reserve(target(CONV, 9))).toBe(10)
  })

  it('MSG-26, 7.5 étape 3 : un numéro rendu, toujours le dernier réservé, est réservé de nouveau', () => {
    const seqs = createSeqReservations()
    const refused = seqs.reserve(target(CONV, 4))

    seqs.release(target(CONV, 4), refused)

    expect(seqs.reserve(target(CONV, 4))).toBe(5)
  })

  it('A06 : un numéro rendu après qu’un suivant a été réservé reste pris (jamais deux envois sur le même)', () => {
    const seqs = createSeqReservations()
    const refused = seqs.reserve(target(CONV, 4))
    expect(seqs.reserve(target(CONV, 4))).toBe(6)

    seqs.release(target(CONV, 4), refused)

    expect(seqs.reserve(target(CONV, 4))).toBe(7)
  })

  it('MSG-26 : rendre un numéro ne touche que sa conversation', () => {
    const seqs = createSeqReservations()
    seqs.reserve(target(CONV, 4))
    const other = seqs.reserve(target(OTHER, 1))

    seqs.release(target(OTHER, 1), other)

    expect(seqs.reserve(target(CONV, 4))).toBe(6)
    expect(seqs.reserve(target(OTHER, 1))).toBe(2)
  })
})
