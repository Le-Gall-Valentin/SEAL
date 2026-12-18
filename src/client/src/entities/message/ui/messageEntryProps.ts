import type { ReactNode } from 'react'
import type { ReceiptMark } from '../model/receiptMarks'
import type { MessageView } from '../model/verifyIncoming'

/** Ce qu'un message du fil reçoit de son groupe (CDC 7.7, maquette Conv-Ordinateur). */
export interface MessageEntryProps {
  readonly view: MessageView
  /** Message vérifié de l'utilisateur : bulle à droite. */
  readonly mine: boolean
  /** Premier et dernier message de son groupe : forme de la bulle (maquette Conv-Ordinateur). */
  readonly first: boolean
  readonly last: boolean
  /** Nom de l'auteur, en tête du groupe d'un autre membre, dans un groupe. */
  readonly author?: string | undefined
  /** Prénom de l'auteur vérifié, pour l'explication ambre ; absent pour un ancien membre, nommé par `author`. */
  readonly senderName?: string | undefined
  /** Identifiant de l'émetteur annoncé par l'enveloppe, s'il est membre (ADR 0048, décision 8). */
  readonly claimedUsername?: string | undefined
  /** `gap` : du message précédent du même auteur à celui-ci. */
  readonly gap?: { readonly from: number; readonly to: number } | null | undefined
  /** Ordinateur, tablette ou téléphone : le bloc rouge du téléphone est plus large (Conv-Telephone-Fil). */
  readonly variant?: 'large' | 'medium' | 'small' | undefined
  /** NR-04 : sur son propre message, « Distribué » ou « Lu » d'après les accusés vérifiés (ADR 0049, décision 13). */
  readonly receipt?: ReceiptMark | undefined
  /** Maquette Signes : identifiant de l'auteur vérifié, pour la carte « Message scellé ». */
  readonly authorUsername?: string | undefined
  /** NR-06 : actions de la carte du sceau (« Exporter une preuve », ADR 0049, décision 14). */
  readonly sealActions?: ReactNode
}
