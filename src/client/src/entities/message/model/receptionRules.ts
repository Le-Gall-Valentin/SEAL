import type { MembershipPeriod as ConversationPeriod } from '@/entities/conversation/@x/message'
import type { MessageRejection, MessageWarning } from '@/shared/crypto'
import type { GroupState } from './groupChain'

/** CDC 7.7 : états d'un message reçu ; le contenu n'est rendu qu'aux états qui suivent `verified`. */
export type MessageStatus =
  | 'pending'
  | 'verified'
  | 'key_changed'
  | 'recipients_mismatch'
  | 'replayed'
  | 'gap'
  | 'clock_skew'
  | MessageRejection

/**
 * Bornes d'une période d'appartenance de la vue d'une conversation (ADR 0046), définie par l'entité conversation ; les
 * règles de réception ne lisent pas son drapeau `deleted` (ADR 0055, décision 14).
 */
export type MembershipPeriod = Pick<ConversationPeriod, 'userId' | 'joinedSeq' | 'leftSeq'>

/** CDC 7.7, étape 10 : 5 minutes entre `sentAt` et `serverReceivedAt`. */
export const CLOCK_SKEW_MS = 5 * 60 * 1000

/**
 * CDC 7.7 étape 8, ADR 0046 : les membres destinataires du message `serverSeq` : ceux dont une période vérifie
 * `joinedSeq < serverSeq` et, si elle est close, `serverSeq ≤ leftSeq`.
 */
export function expectedRecipients(
  periods: readonly MembershipPeriod[],
  serverSeq: number,
): Set<string> {
  return new Set(
    periods
      .filter(
        (period) =>
          period.joinedSeq < serverSeq && (period.leftSeq === null || serverSeq <= period.leftSeq),
      )
      .map((period) => period.userId.toLowerCase()),
  )
}

/**
 * CDC 7.7 étape 8 : `recipientIds` égal aux membres attendus. Un message au-delà de `periodsKnownUpTo` (le
 * `lastServerSeq` de la vue lue) dont la liste diffère rend `stale` : ses périodes sont à relire (ADR 0046,
 * décision 10).
 */
export function judgeRecipients(
  recipientIds: readonly string[],
  periods: readonly MembershipPeriod[],
  periodsKnownUpTo: number,
  serverSeq: number,
): 'ok' | 'recipients_mismatch' | 'stale' {
  const expected = expectedRecipients(periods, serverSeq)
  const given = new Set(recipientIds.map((id) => id.toLowerCase()))
  const same = given.size === expected.size && [...given].every((id) => expected.has(id))
  if (same) {
    return 'ok'
  }
  return serverSeq > periodsKnownUpTo ? 'stale' : 'recipients_mismatch'
}

/**
 * CDC 7.7 étape 8, GRP-12 (ADR 0051, décision 9) : en groupe, `recipientIds` égal aux membres que le journal signé
 * établit à `groupSeq` (`history[groupSeq - 1]`). `groupSeq` 0 donne `recipients_mismatch` ; un `groupSeq` au-delà du
 * journal vérifié, ou un journal pas encore vérifié (`null`), rend `stale` : le journal est à relire, le message attend.
 */
export function judgeGroupRecipients(
  recipientIds: readonly string[],
  history: readonly GroupState[] | null,
  groupSeq: number,
): 'ok' | 'recipients_mismatch' | 'stale' {
  if (groupSeq < 1) {
    return 'recipients_mismatch'
  }
  const state = history?.[groupSeq - 1]
  if (state === undefined) {
    return 'stale'
  }
  const given = new Set(recipientIds.map((id) => id.toLowerCase()))
  return given.size === state.arrivals.size &&
    [...state.arrivals.keys()].every((id) => given.has(id))
    ? 'ok'
    : 'recipients_mismatch'
}

/** `waiting` : un message encore en attente pourrait combler le trou ; le jugement attend (échec fermé). */
export type SequenceVerdict = 'ok' | 'replayed' | 'gap' | 'waiting'

/** CDC 7.7, étape 9 : contre le `senderSeq` précédent du même émetteur ; sans précédent connu, rien à juger. */
export function judgeSequence(
  previous: number | undefined,
  senderSeq: number,
): Exclude<SequenceVerdict, 'waiting'> {
  if (previous === undefined) {
    return 'ok'
  }
  if (senderSeq <= previous) {
    return 'replayed'
  }
  return senderSeq > previous + 1 ? 'gap' : 'ok'
}

/**
 * ADR 0047, point 1 : la séquence de chaque message de la fenêtre chargée, triée par `serverSeq`. Un message encore en
 * attente (`unopened`) entre deux messages d'un émetteur peut être de lui : le trou attend (`waiting`), le message reste
 * `pending` ; jamais `ok`, qu'un serveur obtiendrait en glissant une enveloppe illisible.
 */
export function sequenceVerdicts(
  loaded: readonly {
    readonly messageId: string
    readonly serverSeq: number
    readonly senderId: string
    readonly senderSeq: number
  }[],
  unopened: readonly number[] = [],
): Map<string, SequenceVerdict> {
  const last = new Map<string, { readonly senderSeq: number; readonly serverSeq: number }>()
  const verdicts = new Map<string, SequenceVerdict>()
  for (const message of [...loaded].sort((left, right) => left.serverSeq - right.serverSeq)) {
    const previous = last.get(message.senderId)
    const verdict = judgeSequence(previous?.senderSeq, message.senderSeq)
    const waiting =
      previous !== undefined &&
      unopened.some((seq) => seq > previous.serverSeq && seq < message.serverSeq)
    verdicts.set(message.messageId, verdict === 'gap' && waiting ? 'waiting' : verdict)
    if (previous === undefined || message.senderSeq > previous.senderSeq) {
      last.set(message.senderId, { senderSeq: message.senderSeq, serverSeq: message.serverSeq })
    }
  }
  return verdicts
}

/** CDC 7.7 étape 10, ADR 0047 décision 10 : « à moins de 5 minutes », comme le serveur. */
export function judgeClock(sentAt: number, receivedAt: number): 'ok' | 'clock_skew' {
  return Math.abs(sentAt - receivedAt) >= CLOCK_SKEW_MS ? 'clock_skew' : 'ok'
}

/** Résultats des étapes de 7.7 pour un message. */
export interface ReceptionSteps {
  /** Étapes 1 et 3 à 8 de shared/crypto (openMessage). */
  readonly opened: 'verified' | MessageWarning | MessageRejection
  /** Étape 6 : registre des contacts (KEY-50, KEY-51). */
  readonly key: 'first' | 'known' | 'changed'
  readonly recipients: 'ok' | 'recipients_mismatch' | 'stale'
  readonly sequence: SequenceVerdict
  readonly clock: 'ok' | 'clock_skew'
}

/** CDC 7.7 : le premier écart, dans l'ordre des étapes, donne l'état ; une liste à relire laisse `pending`. */
export function statusOf(steps: ReceptionSteps): MessageStatus {
  if (steps.opened !== 'verified' && steps.opened !== 'recipients_mismatch') {
    return steps.opened
  }
  // ADR 0046 décision 10 : des périodes à relire laissent le message en attente, contenu masqué, quel qu'il soit.
  if (steps.recipients === 'stale') {
    return 'pending'
  }
  if (steps.key === 'changed') {
    return 'key_changed'
  }
  if (steps.opened === 'recipients_mismatch' || steps.recipients === 'recipients_mismatch') {
    return 'recipients_mismatch'
  }
  if (steps.sequence === 'waiting') {
    return 'pending'
  }
  if (steps.sequence !== 'ok') {
    return steps.sequence
  }
  return steps.clock === 'clock_skew' ? 'clock_skew' : 'verified'
}

/** KEY-14, ADR 0049 (décisions 8 et 22) : la plus ancienne des deux révocations connues, ou `null`. */
export function earliestRevocation(served: number | null, listed: number | null): number | null {
  if (served === null) {
    return listed
  }
  return listed === null ? served : Math.min(served, listed)
}
