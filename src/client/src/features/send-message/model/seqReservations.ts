import type { SendTarget } from './sendMessage'

/** CDC 7.5 étape 3, ADR 0046 (décision 3) : les `senderSeq` réservés par cet appareil, par conversation. */
export interface SeqReservations {
  /**
   * Réserve, de façon synchrone, le numéro qui suit le dernier de la vue et le dernier réservé ici : deux envois
   * simultanés en reçoivent deux distincts.
   */
  reserve(target: SendTarget): number
  /**
   * MSG-26 : rend le numéro d'un envoi qui n'a pas abouti, pour que le suivant le reprenne sans laisser de trou (`gap`,
   * 7.7 étape 9). Il n'est rendu que s'il est encore le dernier réservé : un numéro déjà dépassé reste pris (A06).
   */
  release(target: SendTarget, senderSeq: number): void
}

export function createSeqReservations(): SeqReservations {
  const reserved = new Map<string, number>()
  return {
    reserve(target) {
      const next = Math.max(reserved.get(target.id) ?? 0, target.lastSenderSeq ?? 0) + 1
      reserved.set(target.id, next)
      return next
    },
    release(target, senderSeq) {
      if (reserved.get(target.id) === senderSeq) {
        reserved.set(target.id, senderSeq - 1)
      }
    },
  }
}
