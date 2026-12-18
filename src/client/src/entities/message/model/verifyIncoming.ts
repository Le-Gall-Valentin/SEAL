import type { ContactRegistry } from '@/entities/contact/@x/message'
import {
  type IncomingContext,
  type Keyring,
  type KeyStore,
  type MessageRejection,
  type ObservedKey,
  type OpenedMessage,
  openMessage,
} from '@/shared/crypto'
import { equalBytes } from '@/shared/lib'
import type { RecordedCertificate, StoredEnvelope } from '../api/IMessagesApi'
import type { GroupState } from './groupChain'
import {
  earliestRevocation,
  judgeClock,
  judgeGroupRecipients,
  judgeRecipients,
  type MembershipPeriod,
  type MessageStatus,
  sequenceVerdicts,
  statusOf,
} from './receptionRules'

/** Ce que l'ouverture d'un message demande ; `open` se remplace dans les tests. */
export interface OpenDeps {
  readonly store: KeyStore
  readonly keyring: Keyring
  readonly contacts: ContactRegistry
  readonly certificate: (serial: string) => Promise<RecordedCertificate | undefined>
  /** NR-03, ADR 0049 (décision 4) : vrai si l'Autorité épinglée a signé le jeton du message, à ses champs. */
  readonly timestamp: (item: StoredEnvelope) => Promise<boolean>
  /**
   * KEY-13, KEY-14 (décision 8) : la date de révocation de ce numéro de série dans la CRL vérifiée, ou `null` ; rejette
   * tant qu'une CRL périmée n'a pas été relue (le message reste `pending`).
   */
  readonly revocation: (serial: string) => Promise<number | null>
  readonly open?: (
    store: KeyStore,
    keyring: Keyring,
    envelope: unknown,
    context: IncomingContext,
  ) => Promise<OpenedMessage>
}

/** Ce que dit d'un message signé son contenu, gardé en mémoire seulement (KEY-41). */
interface SignedPart {
  readonly senderId: string
  /** KEY-51 : la clé qui a signé, pour rejuger le registre après une acceptation. */
  readonly senderKey: ObservedKey
  /** Certificat révoqué depuis la réception : une IK acceptée auparavant y reste connue (KEY-34). */
  readonly revoked: boolean
  readonly senderSeq: number
  readonly recipientIds: readonly string[]
  /** GRP-12 : la dernière opération de groupe que l'émetteur connaissait ; 0 en conversation directe. */
  readonly groupSeq: number
  readonly body: string
  /** NR-04 : SHA-256 du `SignedPayload` vérifié, que signent les accusés de ce message. */
  readonly payloadHash: Uint8Array
  /** ADR 0061 (décision 3) : l'identifiant du certificat vérifié de l'émetteur, qui nomme un ancien membre. */
  readonly senderUsername: string
}

/** Un message ouvert : les étapes de 7.7 propres au message ; destinataires et séquence se jugent à la présentation. */
export interface OpenedEntry {
  readonly messageId: string
  /** ADR 0048 (décision 8) : l'émetteur annoncé en clair par l'enveloppe ; jamais un auteur vérifié. */
  readonly claimedSenderId: string | null
  readonly serverSeq: number
  readonly serverReceivedAt: number
  readonly opened: 'verified' | 'recipients_mismatch' | MessageRejection
  readonly key: 'first' | 'known' | 'changed'
  readonly clock: 'ok' | 'clock_skew'
  readonly signed: SignedPart | null
}

/** CDC 7.7 : ce qu'un écran montre d'un message ; `body` seulement aux états qui le rendent. */
export interface MessageView {
  readonly messageId: string
  readonly serverSeq: number
  readonly serverReceivedAt: number
  readonly status: MessageStatus
  readonly senderId: string | null
  /**
   * ADR 0048 (décision 8) : l'émetteur annoncé en clair par l'enveloppe (contrôlé par le serveur, 7.6), seulement pour
   * nommer celui dont un message refusé « ne provient peut-être pas » ; `senderId` seul désigne un auteur vérifié.
   */
  readonly claimedSenderId: string | null
  readonly body: string | null
  /** KEY-51, ADR 0047 décision 12 : à l'état `key_changed`, l'IK qui a signé, à montrer puis à repasser à l'acceptation. */
  readonly signerIkPublic: Uint8Array | null
  /** NR-04 : empreinte du `SignedPayload`, pour tout message dont la signature est vérifiée ; sinon `null`. */
  readonly payloadHash: Uint8Array | null
  /** NR-04 : destinataires signés, pour juger « Distribué » et « Lu » de ses propres messages ; sinon `null`. */
  readonly recipientIds: readonly string[] | null
  /**
   * ADR 0061 (décision 3) : l'identifiant que porte le certificat vérifié de l'émetteur (signé par l'Autorité), pour
   * nommer un ancien membre ; absent tant que la signature n'est pas vérifiée.
   */
  readonly senderUsername?: string
}

/** CDC 7.7 : états dont le contenu, bien signé, s'affiche (sous un avertissement ambre hors de `verified`). */
const SHOWN: ReadonlySet<MessageStatus> = new Set([
  'verified',
  'key_changed',
  'recipients_mismatch',
  'replayed',
  'gap',
  'clock_skew',
])

const SERIAL_FORM = /^[A-Za-z0-9_-]{22}$/
const UUID_FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function field(envelope: Readonly<Record<string, unknown>>, name: string): string | null {
  const value = envelope[name]
  return typeof value === 'string' ? value : null
}

/** ADR 0048 (décision 8) : `senderId` en clair de l'enveloppe, s'il a la forme d'un UUID ; sinon rien. */
export function claimedSenderOf(envelope: Readonly<Record<string, unknown>>): string | null {
  const value = field(envelope, 'senderId')
  return value !== null && UUID_FORM.test(value) ? value.toLowerCase() : null
}

/** CDC 7.7 : un message pas encore jugé, contenu masqué. */
export function pendingView(item: StoredEnvelope): MessageView {
  const messageId = item.envelope['messageId']
  return {
    messageId:
      typeof messageId === 'string' ? messageId.toLowerCase() : `#${String(item.serverSeq)}`,
    serverSeq: item.serverSeq,
    serverReceivedAt: item.serverReceivedAt,
    status: 'pending',
    senderId: null,
    claimedSenderId: claimedSenderOf(item.envelope),
    body: null,
    signerIkPublic: null,
    payloadHash: null,
    recipientIds: null,
  }
}

function refused(item: StoredEnvelope, messageId: string, status: MessageRejection): OpenedEntry {
  return {
    messageId,
    claimedSenderId: claimedSenderOf(item.envelope),
    serverSeq: item.serverSeq,
    serverReceivedAt: item.serverReceivedAt,
    opened: status,
    key: 'known',
    clock: 'ok',
    signed: null,
  }
}

/**
 * CDC 7.7, étapes 1 et 3 à 7, et 10 : vérifie le jeton d'horodatage (NR-03), charge le certificat de l'émetteur par
 * son numéro de série (étape 6, révocation du serveur ou de la CRL jugée à `serverReceivedAt`), ouvre l'enveloppe,
 * consulte le registre des contacts (KEY-50, KEY-51) et juge l'horloge. Échoue fermé : sans certificat lisible, aucune
 * ouverture.
 */
export async function openEntry(
  deps: OpenDeps,
  item: StoredEnvelope,
  conversationId: string,
): Promise<OpenedEntry> {
  const messageId = field(item.envelope, 'messageId')?.toLowerCase() ?? `#${String(item.serverSeq)}`
  const serial = field(item.envelope, 'senderCertSerial')
  // SEC-01 : 16 octets en base64url (22 caractères) avant de servir de segment d'URL.
  if (serial === null || !SERIAL_FORM.test(serial)) {
    return refused(item, messageId, 'integrity_failed')
  }
  // NR-03, ADR 0049 (décision 4) : le jeton d'abord ; son serverReceivedAt, signé, juge ensuite le certificat (KEY-14).
  if (!(await deps.timestamp(item))) {
    return refused(item, messageId, 'integrity_failed')
  }
  const recorded = await deps.certificate(serial)
  if (recorded === undefined) {
    return refused(item, messageId, 'signature_invalid')
  }
  const { revokedAt: servedRevokedAt, ...senderCertificate } = recorded
  const revokedAt = earliestRevocation(servedRevokedAt, await deps.revocation(serial))
  const result = await (deps.open ?? openMessage)(deps.store, deps.keyring, item.envelope, {
    senderCertificate,
    receivedAt: item.serverReceivedAt,
    senderRevokedAt: revokedAt,
  })
  if (result.status !== 'verified' && result.status !== 'recipients_mismatch') {
    return refused(item, messageId, result.status)
  }
  const message = result.message
  // CDC 7.7 étape 5 : signé pour une autre conversation, il a été déplacé (rejeu d'un serveur compromis).
  if (message.conversationId !== conversationId.toLowerCase()) {
    return refused(item, messageId, 'integrity_failed')
  }
  // ADR 0049 (décision 3) : le certificat que openMessage vient de vérifier date la clé vue.
  const seen = {
    certSerial: message.senderCertSerial,
    ikPublic: message.senderIkPublic,
    notBefore: senderCertificate.notBefore,
  }
  const own = message.senderId === deps.keyring.userId.toLowerCase()
  // ADR 0047 décision 7 : un message « de soi » n'est signé que par l'IK du trousseau ; toute autre est une
  // substitution (serveur compromis, Autorité comprise).
  if (own && !equalBytes(message.senderIkPublic, deps.keyring.identityPublicKey)) {
    return refused(item, messageId, 'signature_invalid')
  }
  // KEY-50, KEY-51 (ADR 0047) : seule la clé courante d'un contact, dans un message qui lui est destiné, écrit le
  // registre. Un certificat révoqué depuis (`revokedAt`, donné par le serveur) ou un message transféré
  // (recipients_mismatch) se comparent sans rien écrire : une IK jamais acceptée reste `key_changed`, et l'historique
  // d'avant une réinitialisation, signé par une IK acceptée auparavant, reste connu.
  const key = own
    ? 'known'
    : revokedAt !== null || result.status === 'recipients_mismatch'
      ? await deps.contacts.compare(message.senderId, seen, revokedAt !== null)
      : await deps.contacts.observe(message.senderId, seen)
  return {
    messageId,
    claimedSenderId: claimedSenderOf(item.envelope),
    serverSeq: item.serverSeq,
    serverReceivedAt: item.serverReceivedAt,
    opened: result.status,
    key,
    clock: judgeClock(message.sentAt, item.serverReceivedAt),
    signed: {
      senderId: message.senderId,
      senderKey: seen,
      revoked: revokedAt !== null,
      senderSeq: message.senderSeq,
      recipientIds: message.recipientIds,
      groupSeq: message.groupSeq,
      body: message.body,
      payloadHash: message.payloadHash,
      senderUsername: senderCertificate.username,
    },
  }
}

/**
 * La vue lue de la conversation : ses périodes et le `serverSeq` jusqu'où elles valent (ADR 0046). Pour un groupe,
 * `group` porte l'état du journal signé après chaque opération, `null` tant qu'il n'est pas vérifié : l'étape 8 juge
 * alors les destinataires à `groupSeq`, non par les périodes (GRP-12, ADR 0051, décision 9).
 */
export interface PeriodsView {
  readonly memberships: readonly MembershipPeriod[]
  readonly lastServerSeq: number
  readonly group?: { readonly history: readonly GroupState[] | null }
}

/** CDC 7.7 étape 8 : les destinataires d'un message ouvert, par le journal en groupe, par les périodes sinon. */
export function judgeEntryRecipients(
  entry: OpenedEntry,
  view: PeriodsView,
): 'ok' | 'recipients_mismatch' | 'stale' {
  if (entry.signed === null) {
    return 'ok'
  }
  if (view.group !== undefined) {
    return judgeGroupRecipients(
      entry.signed.recipientIds,
      view.group.history,
      entry.signed.groupSeq,
    )
  }
  return judgeRecipients(
    entry.signed.recipientIds,
    view.memberships,
    view.lastServerSeq,
    entry.serverSeq,
  )
}

/**
 * CDC 7.7, étapes 2, 8 et 9 (ADR 0047, point 1) : la fenêtre chargée, triée par `serverSeq`, sans doublon de
 * `messageId`, jugée contre les périodes de la vue ; rejouée à chaque page ou vue nouvelle.
 */
export function present(
  entries: readonly OpenedEntry[],
  view: PeriodsView,
  unopened: readonly number[] = [],
): MessageView[] {
  const unique = new Map<string, OpenedEntry>()
  for (const entry of [...entries].sort((left, right) => left.serverSeq - right.serverSeq)) {
    if (!unique.has(entry.messageId)) {
      unique.set(entry.messageId, entry)
    }
  }
  const loaded = [...unique.values()]
  const sequences = sequenceVerdicts(
    loaded.flatMap((entry) =>
      entry.signed === null
        ? []
        : [
            {
              messageId: entry.messageId,
              serverSeq: entry.serverSeq,
              senderId: entry.signed.senderId,
              senderSeq: entry.signed.senderSeq,
            },
          ],
    ),
    unopened,
  )
  return loaded.map((entry) => {
    const status = statusOf({
      opened: entry.opened,
      key: entry.key,
      recipients: judgeEntryRecipients(entry, view),
      sequence: sequences.get(entry.messageId) ?? 'ok',
      clock: entry.clock,
    })
    return {
      messageId: entry.messageId,
      serverSeq: entry.serverSeq,
      serverReceivedAt: entry.serverReceivedAt,
      status,
      senderId: entry.signed?.senderId ?? null,
      claimedSenderId: entry.claimedSenderId,
      body: SHOWN.has(status) ? (entry.signed?.body ?? null) : null,
      signerIkPublic: status === 'key_changed' ? (entry.signed?.senderKey.ikPublic ?? null) : null,
      payloadHash: entry.signed?.payloadHash ?? null,
      recipientIds: entry.signed?.recipientIds ?? null,
      ...(entry.signed === null ? {} : { senderUsername: entry.signed.senderUsername }),
    }
  })
}
