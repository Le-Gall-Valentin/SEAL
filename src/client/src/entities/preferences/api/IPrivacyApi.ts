/** ACC-06, ADR 0056 (décision 3) : confidentialité du compte, un objet fermé. */
export type InvitationPolicy = 'EVERYONE' | 'NOBODY'

export interface Privacy {
  /** FRD-03 : qui peut envoyer une invitation à ce compte. */
  readonly invitationPolicy: InvitationPolicy
  /** NR-04 : les READ ne partent que si vrai. */
  readonly readReceipts: boolean
  /** CNV-09 : l'indicateur de frappe. */
  readonly typingIndicators: boolean
}

/** Port de la confidentialité du compte. */
export interface IPrivacyApi {
  privacy(signal?: AbortSignal): Promise<Privacy>
  /** Remplace l'objet entier ; rend ce que le serveur a enregistré. */
  save(privacy: Privacy): Promise<Privacy>
}
