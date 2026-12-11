import type { Page } from '@/shared/lib'

export type { Page }

/** CNV-01, GRP-01 : conversation directe entre deux amis, ou groupe de 2 à 50 membres. */
export type ConversationType = 'DIRECT' | 'GROUP'

/** GRP-03 : un administrateur par groupe ; tous les membres d'une directe sont `MEMBER`. */
export type MemberRole = 'ADMIN' | 'MEMBER'

/** Membre actif au compte actif (ADR 0039, point 6), dans l'ordre d'arrivée ; profil visible par API-01. */
export interface Member {
  readonly userId: string
  readonly username: string
  readonly displayName: string
  readonly role: MemberRole
  /** ACC-07, ADR 0055 (décision 9) : compte supprimé, gardé dans sa directe ; identifiant et nom vides, jamais rendus. */
  readonly deleted: boolean
}

/** CNV-04 : une conversation telle que l'appelant la voit (14.5, ADR 0046). */
export interface Conversation {
  readonly id: string
  readonly type: ConversationType
  /** Nom du groupe ; `null` pour une directe, nommée par son interlocuteur. */
  readonly name: string | null
  readonly members: readonly Member[]
  readonly createdAt: Date
  readonly lastServerSeq: number
  /** CNV-04 : le plus grand `senderSeq` du lecteur, ou `null` (ADR 0043, point 6). */
  readonly lastSenderSeq: number | null
  /** 7.7 étape 8, ADR 0046 : les périodes d'appartenance que le lecteur voit. */
  readonly memberships: readonly MembershipPeriod[]
  /** CNV-04 : le dernier message visible, l'enveloppe opaque, la date en millisecondes, ou `null`. */
  readonly lastEnvelope: {
    readonly serverSeq: number
    readonly serverReceivedAt: number
    readonly envelope: Readonly<Record<string, unknown>>
    /** NR-03 : jeton d'horodatage, opaque (ADR 0049). */
    readonly timestampToken?: Readonly<Record<string, unknown>>
  } | null
  /** CNV-04 : messages des autres après le pointeur de lecture et l'arrivée du lecteur (ADR 0046). */
  readonly unreadCount: number
  /**
   * CNV-07, ADR 0056 (décision 22) : groupe quitté par le lecteur, servi tel qu'à son départ ; lisible jusqu'à lui,
   * sans envoi.
   */
  readonly left: boolean
}

/**
 * ADR 0046 : période d'appartenance d'un membre ; `leftSeq` vaut `null` tant qu'il est membre. `deleted` : compte
 * supprimé (ADR 0055, décision 14).
 */
export interface MembershipPeriod {
  readonly userId: string
  readonly joinedSeq: number
  readonly leftSeq: number | null
  readonly deleted: boolean
}

/** Port des lectures de la section 14.5 : la liste page par page, et le détail d'une conversation. */
export interface IConversationsApi {
  list(after: string | null, signal?: AbortSignal): Promise<Page<Conversation>>
  get(id: string, signal?: AbortSignal): Promise<Conversation>
}

/**
 * GRP-10, ADR 0051 (décision 2) : `op`, la part signée qu'une action de groupe joint à sa route ; type, cibles et nom
 * se déduisent de la route. Octets en base64url, `at` en ISO 8601 à la milliseconde.
 */
export interface GroupOpBody {
  readonly seq: number
  readonly prevHash: string
  readonly actorCertSerial: string
  readonly at: string
  readonly signature: string
}
