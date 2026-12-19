import type { ContactRegistry } from '@/entities/contact'
import {
  type ChosenSubkey,
  chooseSubkey,
  compareOwnKeys,
  type EnvelopeWire,
  type Keyring,
  type KeyStore,
  sealMessage,
  type ServedUserKeys,
  SubkeyUnavailableError,
} from '@/shared/crypto'
import { ApiError, NetworkError } from '@/shared/lib'
import type { SendAck } from '../api/sendMessageApi'

/** La conversation telle que sa vue la décrit au moment d'envoyer (CNV-04, 7.5 étape 1). */
export interface SendTarget {
  readonly id: string
  readonly type: 'DIRECT' | 'GROUP'
  /** Membres actifs, émetteur compris ; en groupe, ceux du journal signé vérifié (GRP-12, ADR 0051). */
  readonly memberIds: readonly string[]
  readonly lastSenderSeq: number | null
  /** GRP-12 : en groupe, le dernier `seq` du journal vérifié ; 0 en directe, et 0 en groupe tant qu'il ne l'est pas. */
  readonly groupSeq: number
}

export type SendFailure =
  | 'key_unavailable'
  | 'key_change_unaccepted'
  | 'identity_replaced'
  | 'not_friends'
  | 'rate_limited'
  | 'refused'
  | 'network'

/** SEC-10, ADR 0048 (décision 16) : un 429 sans Retry-After lisible vaut une minute, comme ailleurs. */
export const DEFAULT_RETRY_SECONDS = 60

export type SendResult =
  | ({ readonly ok: true; readonly senderSeq: number } & SendAck)
  | {
      readonly ok: false
      readonly reason: Exclude<SendFailure, 'rate_limited' | 'refused' | 'key_change_unaccepted'>
    }
  | {
      readonly ok: false
      readonly reason: 'key_change_unaccepted'
      /** KEY-51 : le contact dont la nouvelle clé attend l'acceptation. */
      readonly userId: string
    }
  | {
      readonly ok: false
      readonly reason: 'rate_limited'
      readonly retryAfterSeconds: number | null
    }
  | { readonly ok: false; readonly reason: 'refused'; readonly code: string }

/** Ce que l'envoi demande ; `choose` et `seal` se remplacent dans les tests. */
export interface SendDeps {
  readonly store: KeyStore
  readonly keyring: Keyring
  readonly now: () => number
  /** Numéro de série du certificat enregistré sur l'appareil (MSG-24). */
  readonly ownSerial: () => Promise<string | undefined>
  /** API-02 : clés servies d'un membre ; `fresh` relit le serveur. */
  readonly userKeys: (userId: string, fresh: boolean) => Promise<ServedUserKeys | undefined>
  readonly contacts: ContactRegistry
  /** Relit la vue de la conversation (membres, dernier `senderSeq`). */
  readonly readTarget: () => Promise<SendTarget>
  /**
   * ADR 0046 décision 3 : réserve, de façon synchrone, le `senderSeq` suivant pour cette conversation (au-delà du
   * dernier de la vue et du dernier réservé par cet appareil) ; deux envois simultanés en reçoivent deux distincts.
   */
  readonly reserveSeq: (target: SendTarget) => number
  /** MSG-26, 7.5 étape 3 : rend le `senderSeq` d'un envoi qui n'a pas abouti (voir SeqReservations.release). */
  readonly releaseSeq: (target: SendTarget, senderSeq: number) => void
  /** `msg.send`, puis son accusé ; lève ApiError (trame `error`) ou NetworkError. */
  readonly transmit: (envelope: EnvelopeWire, senderSeq: number) => Promise<SendAck>
  /** KEY-34 : l'identité de cet appareil a été remplacée ailleurs. */
  readonly identityReplaced: () => void
  /** CNV-02, ADR 0061 (décision 4) : l'amitié avec ce compte, relue du serveur. */
  readonly isFriend: (userId: string) => Promise<boolean>
  readonly choose?: typeof chooseSubkey
  readonly seal?: typeof sealMessage
}

/** ADR 0047, point 3 : refus qu'une relecture de la vue ou des clés peut lever. */
const RECOVERABLE = new Set<string>(['DUPLICATE_MESSAGE', 'RECIPIENTS_MISMATCH', 'KEY_NOT_FOUND'])

type Prepared =
  | { readonly ok: true; readonly recipients: readonly ChosenSubkey[]; readonly serial: string }
  | { readonly ok: false; readonly reason: 'key_unavailable' | 'identity_replaced' | 'not_friends' }
  | { readonly ok: false; readonly reason: 'key_change_unaccepted'; readonly userId: string }

/** CDC 7.5 étapes 1 et 2, KEY-20, KEY-51 : la sous-clé vérifiée de chaque membre, émetteur compris. */
async function prepare(deps: SendDeps, target: SendTarget, fresh: boolean): Promise<Prepared> {
  const serial = await deps.ownSerial()
  if (serial === undefined) {
    return { ok: false, reason: 'identity_replaced' }
  }
  const own = deps.keyring.userId.toLowerCase()
  const recipients: ChosenSubkey[] = []
  for (const memberId of target.memberIds) {
    const served = await deps.userKeys(memberId, fresh)
    if (served === undefined) {
      // ADR 0061 (décision 4) : API-02 réserve les clés aux amis ; en directe, un refus hors amitié dit NOT_FRIENDS.
      // A10 : une liste d'amis illisible ne fait pas lever l'envoi ; la raison reste « clé indisponible ».
      const notFriend =
        target.type === 'DIRECT' &&
        memberId.toLowerCase() !== own &&
        !(await deps.isFriend(memberId).catch(() => true))
      return { ok: false, reason: notFriend ? 'not_friends' : 'key_unavailable' }
    }
    if (memberId.toLowerCase() === own && compareOwnKeys(deps.keyring, served).kind === 'foreign') {
      return { ok: false, reason: 'identity_replaced' }
    }
    let chosen: ChosenSubkey
    try {
      chosen = await (deps.choose ?? chooseSubkey)(deps.store, served, memberId, deps.now())
    } catch (error) {
      if (error instanceof SubkeyUnavailableError) {
        return { ok: false, reason: 'key_unavailable' }
      }
      throw error
    }
    if (memberId.toLowerCase() !== own) {
      await deps.contacts.observe(memberId, {
        certSerial: chosen.certSerial,
        ikPublic: chosen.ikPublic,
        notBefore: chosen.notBefore,
      })
      if (await deps.contacts.sendBlocked(memberId)) {
        return { ok: false, reason: 'key_change_unaccepted', userId: memberId }
      }
    }
    recipients.push(chosen)
  }
  return { ok: true, recipients, serial }
}

/**
 * CDC 7.5 (ADR 0047) : scelle `body` pour les membres de la vue et l'envoie par `msg.send`. Une seule reprise, avec un
 * scellement neuf, après DUPLICATE_MESSAGE, RECIPIENTS_MISMATCH ou KEY_NOT_FOUND (vue et clés relues).
 * CERTIFICATE_REVOKED, ou un certificat servi pour soi d'une autre IK, signale l'identité remplacée (KEY-34).
 */
export async function sendMessage(
  deps: SendDeps,
  target: SendTarget,
  body: string,
): Promise<SendResult> {
  try {
    return await sendWithOneRetry(deps, target, body)
  } catch (error) {
    // TRN-15 : une coupure, à n'importe quelle étape (clés, vue, accusé), rend le même résultat.
    if (error instanceof NetworkError) {
      return { ok: false, reason: 'network' }
    }
    throw error
  }
}

/** Même groupe, même `groupSeq`, mêmes membres : le journal n'a pas bougé. */
function sameGroupTarget(before: SendTarget, after: SendTarget): boolean {
  if (before.type !== 'GROUP' || after.type !== 'GROUP' || before.groupSeq !== after.groupSeq) {
    return false
  }
  const members = new Set(before.memberIds)
  return after.memberIds.length === members.size && after.memberIds.every((id) => members.has(id))
}

async function sendWithOneRetry(
  deps: SendDeps,
  target: SendTarget,
  body: string,
): Promise<SendResult> {
  let current = target
  for (let attempt = 0; ; attempt += 1) {
    // GRP-13 : un groupe dont le journal n'est pas vérifié ne reçoit rien (ADR 0051, décision 9).
    if (current.type === 'GROUP' && current.groupSeq < 1) {
      return { ok: false, reason: 'refused', code: 'GROUP_UNVERIFIED' }
    }
    const prepared = await prepare(deps, current, attempt > 0)
    if (!prepared.ok) {
      if (prepared.reason === 'identity_replaced') {
        deps.identityReplaced()
      }
      return prepared
    }
    const senderSeq = deps.reserveSeq(current)
    let sent: { readonly messageId: string; readonly ack: SendAck }
    try {
      // 7.5 étapes 3 à 8 : messageId, sel et CEK neufs à chaque scellement (MSG-25) ; la CEK est oubliée par sealMessage.
      const envelope = await (deps.seal ?? sealMessage)(deps.keyring, {
        conversationId: current.id,
        conversationType: current.type === 'DIRECT' ? 1 : 2,
        senderCertSerial: prepared.serial,
        sentAt: deps.now(),
        senderSeq,
        groupSeq: current.type === 'GROUP' ? current.groupSeq : 0,
        body,
        recipients: prepared.recipients,
      })
      sent = { messageId: envelope.messageId, ack: await deps.transmit(envelope, senderSeq) }
    } catch (error) {
      // MSG-26, 7.5 étape 3 : un envoi qui n'a pas abouti rend son numéro, que le suivant reprend ; sinon ses
      // destinataires verraient un trou (« un message n'est jamais arrivé », 7.7 étape 9). Sans risque si le message a
      // tout de même été stocké (coupure après l'envoi) : le serveur refuse un senderSeq déjà stocké par
      // DUPLICATE_MESSAGE (ADR 0046, décision 3), et la reprise relit la vue.
      deps.releaseSeq(current, senderSeq)
      if (!(error instanceof ApiError)) {
        throw error
      }
      if (error.code === 'CERTIFICATE_REVOKED') {
        deps.identityReplaced()
        return { ok: false, reason: 'identity_replaced' }
      }
      if (error.code === 'NOT_FRIENDS') {
        return { ok: false, reason: 'not_friends' }
      }
      if (error.code === 'RATE_LIMITED') {
        return { ok: false, reason: 'rate_limited', retryAfterSeconds: error.retryAfterSeconds }
      }
      if (attempt > 0 || !RECOVERABLE.has(error.code)) {
        return { ok: false, reason: 'refused', code: error.code }
      }
      let reread: SendTarget
      try {
        reread = await deps.readTarget()
      } catch (failure) {
        // A10 : une vue qui ne se relit plus (conversation disparue entre-temps) refuse l'envoi, avec son code.
        if (failure instanceof ApiError) {
          return { ok: false, reason: 'refused', code: failure.code }
        }
        throw failure
      }
      // 7.5, GRP-12, ADR 0053 (décision 8) : en groupe, les destinataires viennent du journal ; inchangé, il referait le même envoi.
      if (error.code === 'RECIPIENTS_MISMATCH' && sameGroupTarget(current, reread)) {
        return { ok: false, reason: 'refused', code: error.code }
      }
      current = reread
      continue
    }
    // MSG-27, A08 : un accusé vaut pour l'enveloppe envoyée, et pour elle seule ; le numéro reste alors pris.
    if (sent.ack.messageId !== sent.messageId) {
      return { ok: false, reason: 'refused', code: 'ACK_MISMATCH' }
    }
    return { ok: true, senderSeq, ...sent.ack }
  }
}
