import type { SendTarget } from './sendMessage'

/** CDC 7.5 étape 3, ADR 0046 (décision 3), ADR 0063 : les `senderSeq` réservés par cet appareil, par conversation. */
export interface SeqReservations {
  /**
   * Réserve, de façon synchrone, le numéro qui suit le dernier de la vue et le dernier réservé ici : deux envois
   * simultanés en reçoivent deux distincts. ADR 0063 (décisions 1 et 4) : reprend le numéro mis de côté pour ce même
   * texte, s'il est encore le dernier réservé et que la vue ne l'a pas atteint ; toute autre réservation l'oublie.
   */
  reserve(target: SendTarget, body: string): number
  /**
   * 7.5 étape 3 (MSG-26, MSG-10, TRN-15, ADR 0047 point 3), ADR 0063 : met de côté, avec son texte, le numéro d'un envoi
   * qui n'a pas abouti, pour que la reprise de ce texte le reprenne sans laisser de trou (`gap`, 7.7 étape 9). Un
   * numéro déjà dépassé par une autre réservation reste pris (A06, décision 5).
   */
  release(target: SendTarget, senderSeq: number, body: string): void
}

interface Parked {
  readonly senderSeq: number
  readonly body: string
}

/** Règle isolée et testable, propre à une instance du hook d'envoi ; une entrée de côté au plus par conversation. */
export function createSeqReservations(): SeqReservations {
  const reserved = new Map<string, number>()
  const parked = new Map<string, Parked>()
  return {
    reserve(target, body) {
      const last = reserved.get(target.id) ?? 0
      const view = target.lastSenderSeq ?? 0
      const kept = parked.get(target.id)
      parked.delete(target.id)
      // ADR 0063 (décision 1) : seul le même texte reprend le numéro ; un autre texte prend le suivant (CDC, section 3).
      if (
        kept !== undefined &&
        kept.body === body &&
        kept.senderSeq === last &&
        kept.senderSeq > view
      ) {
        return kept.senderSeq
      }
      const next = Math.max(last, view) + 1
      reserved.set(target.id, next)
      return next
    },
    release(target, senderSeq, body) {
      if (reserved.get(target.id) === senderSeq) {
        parked.set(target.id, { senderSeq, body })
      }
    },
  }
}
