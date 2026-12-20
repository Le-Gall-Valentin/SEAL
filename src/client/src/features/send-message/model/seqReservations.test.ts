import { describe, expect, it } from 'vitest'
import { createSeqReservations } from './seqReservations'
import type { SendTarget } from './sendMessage'

const CONV = '0193a1b2-0000-7000-8000-0000000000cc'
const OTHER = '0193a1b2-0000-7000-8000-0000000000dd'

function target(id: string, lastSenderSeq: number | null): SendTarget {
  return { id, type: 'DIRECT', memberIds: [], lastSenderSeq, groupSeq: 0 }
}

describe('features/send-message : réservation du senderSeq (CDC 7.5 étape 3, ADR 0046 décision 3, ADR 0063)', () => {
  it('7.5 étape 3 : le premier numéro suit le dernier de la vue ; sans précédent, 1', () => {
    const seqs = createSeqReservations()

    expect(seqs.reserve(target(CONV, 4), 'a')).toBe(5)
    expect(seqs.reserve(target(OTHER, null), 'a')).toBe(1)
  })

  it('ADR 0046 décision 3, A06 : deux réservations de suite reçoivent deux numéros distincts', () => {
    const seqs = createSeqReservations()

    expect(seqs.reserve(target(CONV, 4), 'a')).toBe(5)
    expect(seqs.reserve(target(CONV, 4), 'a')).toBe(6)
  })

  it('ADR 0046 décision 3 : une vue plus avancée (autre appareil) l’emporte sur la réservation locale', () => {
    const seqs = createSeqReservations()
    seqs.reserve(target(CONV, 4), 'a')

    expect(seqs.reserve(target(CONV, 9), 'a')).toBe(10)
  })

  it('ADR 0063 décision 1, MSG-26 : un numéro mis de côté est repris, une fois, par le même texte', () => {
    const seqs = createSeqReservations()
    const refused = seqs.reserve(target(CONV, 4), 'rendez-vous à 14 h')

    seqs.release(target(CONV, 4), refused, 'rendez-vous à 14 h')

    expect(seqs.reserve(target(CONV, 4), 'rendez-vous à 14 h')).toBe(5)
    expect(seqs.reserve(target(CONV, 4), 'rendez-vous à 14 h')).toBe(6)
  })

  it('ADR 0063 décision 1, CDC 3 : un autre texte ne reprend jamais un numéro mis de côté (pas de substitution sans trou)', () => {
    const seqs = createSeqReservations()
    const refused = seqs.reserve(target(CONV, 4), 'rendez-vous à 14 h')

    seqs.release(target(CONV, 4), refused, 'rendez-vous à 14 h')

    expect(seqs.reserve(target(CONV, 4), 'rendez-vous à 15 h, pas 14 h')).toBe(6)
    // Oublié dès la réservation d'un autre texte : le même texte, renvoyé ensuite, prend lui aussi un numéro neuf.
    expect(seqs.reserve(target(CONV, 4), 'rendez-vous à 14 h')).toBe(7)
  })

  it('ADR 0063 décision 4 : un numéro mis de côté que la vue a déjà atteint (accusé perdu) n’est pas repris', () => {
    const seqs = createSeqReservations()
    const refused = seqs.reserve(target(CONV, 4), 'a')

    seqs.release(target(CONV, 4), refused, 'a')

    expect(seqs.reserve(target(CONV, 5), 'a')).toBe(6)
  })

  it('ADR 0063 décision 5, A06 : un numéro rendu après qu’un suivant a été réservé reste pris', () => {
    const seqs = createSeqReservations()
    const refused = seqs.reserve(target(CONV, 4), 'a')
    expect(seqs.reserve(target(CONV, 4), 'b')).toBe(6)

    seqs.release(target(CONV, 4), refused, 'a')

    expect(seqs.reserve(target(CONV, 4), 'a')).toBe(7)
  })

  it('ADR 0063 décision 5, A06 : le dernier numéro rendu, un plus ancien encore en vol, ne fait jamais reprendre celui du plus ancien', () => {
    const seqs = createSeqReservations()
    expect(seqs.reserve(target(CONV, 4), 'a')).toBe(5)
    const refused = seqs.reserve(target(CONV, 4), 'b')

    seqs.release(target(CONV, 4), refused, 'b')

    expect(seqs.reserve(target(CONV, 4), 'b')).toBe(6)
    expect(seqs.reserve(target(CONV, 4), 'c')).toBe(7)
  })

  it('ADR 0063 : mettre un numéro de côté ne touche que sa conversation', () => {
    const seqs = createSeqReservations()
    seqs.reserve(target(CONV, 4), 'a')
    const other = seqs.reserve(target(OTHER, 1), 'a')

    seqs.release(target(OTHER, 1), other, 'a')

    expect(seqs.reserve(target(CONV, 4), 'a')).toBe(6)
    expect(seqs.reserve(target(OTHER, 1), 'a')).toBe(2)
  })
})
