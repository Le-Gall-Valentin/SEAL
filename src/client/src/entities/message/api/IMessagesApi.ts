import type { CertificateView, OwnKeysView } from '@/entities/keyring/@x/message'

/** CNV-05 : un élément de l'historique ou du relais, la date en millisecondes, l'enveloppe opaque (lue par 7.7). */
export interface StoredEnvelope {
  readonly serverSeq: number
  readonly serverReceivedAt: number
  readonly envelope: Readonly<Record<string, unknown>>
  /** NR-03 : jeton d'horodatage, opaque ici comme l'enveloppe, lu par la vérification (ADR 0049). */
  readonly timestampToken?: Readonly<Record<string, unknown>>
}

/** CNV-05 : une page de l'historique ; `next` est le curseur à repasser dans le même sens, ou `null`. */
export interface HistoryPage {
  readonly items: readonly StoredEnvelope[]
  readonly next: number | null
}

/** 14.3, ADR 0043 point 10 : un certificat servi et sa révocation, en millisecondes, ou `null`. */
export type RecordedCertificate = CertificateView & { readonly revokedAt: number | null }

/** CNV-05 : `before` ou `after`, pas les deux ; sans curseur, les derniers messages. */
export interface HistoryCursor {
  readonly before?: number
  readonly after?: number
  readonly limit?: number
}

/** Port de la tranche message : le modèle ne connaît que lui. */
export interface IMessagesApi {
  history(conversationId: string, cursor: HistoryCursor, signal?: AbortSignal): Promise<HistoryPage>
  /** 14.3 : le certificat de ce numéro de série, ou rien s'il est inconnu ou hors d'accès (404). */
  certificate(serial: string, signal?: AbortSignal): Promise<RecordedCertificate | undefined>
  /** API-02, KEY-20 : certificat courant et sous-clés d'un membre, ou rien (404). */
  userKeys(userId: string, signal?: AbortSignal): Promise<OwnKeysView | undefined>
  /** NR-05 : accusés signés de l'un de ses messages, date en millisecondes ; le serveur les réserve à l'émetteur. */
  receipts(messageId: string, signal?: AbortSignal): Promise<readonly ReceiptView[]>
  /** GRP-12, ADR 0051 (décision 5) : une page du journal signé d'un groupe, après `after`, 50 opérations au plus. */
  groupOps(conversationId: string, after: number, signal?: AbortSignal): Promise<GroupOpsPage>
}

/** NR-04, NR-05 : un accusé servi (PROTOCOL.md 10.2), date en millisecondes, octets en base64url. */
export interface ReceiptView {
  readonly kind: 1 | 2
  readonly messageId: string
  readonly conversationId: string
  readonly recipientId: string
  readonly recipientCertSerial: string
  readonly payloadHash: string
  readonly at: number
  readonly signature: string
}

/**
 * GRP-12 : une opération du journal telle que la sert le serveur (ADR 0051, décision 5), date en millisecondes, octets
 * en base64url ; de même forme que `ServedGroupOp` de shared/crypto, que `api/` n'importe pas (ADR 0012).
 */
export interface GroupOpView {
  readonly conversationId: string
  readonly seq: number
  readonly actorId: string
  readonly type: 1 | 2 | 3 | 4 | 5
  readonly prevHash: string
  readonly actorCertSerial: string
  readonly targets: readonly string[]
  readonly name: string
  readonly at: number
  readonly signature: string
}

/** GRP-12 : une page du journal d'un groupe, par `seq` croissant, et le `seq` après lequel lire la suite. */
export interface GroupOpsPage {
  readonly items: readonly GroupOpView[]
  readonly next: number | null
}
