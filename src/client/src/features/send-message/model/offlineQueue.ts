import type { RealtimeStatus } from '@/entities/session'
import type { SendResult } from './sendMessage'

/** MSG-10 : le refus qui met un message de la file en échec, sans reprise. */
export type QueuedFailure = Exclude<SendResult, { readonly ok: true }>

/**
 * MSG-10, ADR 0056 (décision 8) : un texte écrit hors ligne, en mémoire seulement (KEY-41). Il n'a ni `messageId`, ni
 * `sentAt`, ni sel : ils naissent au scellement, à la reconnexion (MSG-25).
 */
export interface QueuedMessage {
  /** Identifiant local de la file, sans rien de secret. */
  readonly localId: string
  readonly conversationId: string
  readonly body: string
  /** `null` tant qu'il attend ; le refus reçu sinon. */
  readonly failure: QueuedFailure | null
}

export function enqueue(
  queue: readonly QueuedMessage[],
  localId: string,
  conversationId: string,
  body: string,
): readonly QueuedMessage[] {
  return [...queue, { localId, conversationId: conversationId.toLowerCase(), body, failure: null }]
}

/** Accusé par le serveur : le message est dans le fil, il quitte la file. */
export function settle(queue: readonly QueuedMessage[], localId: string): readonly QueuedMessage[] {
  return queue.filter((item) => item.localId !== localId)
}

/** Refusé : il reste montré, en échec, et ne repart plus ; son texte revient au composeur (décision 27). */
export function failQueued(
  queue: readonly QueuedMessage[],
  localId: string,
  failure: QueuedFailure,
): readonly QueuedMessage[] {
  return queue.map((item) => (item.localId === localId ? { ...item, failure } : item))
}

/** ADR 0056 (décision 27) : le texte refusé est repris dans le composeur ; il quitte la file. */
export function discard(
  queue: readonly QueuedMessage[],
  localId: string,
): readonly QueuedMessage[] {
  return queue.filter((item) => item.localId !== localId)
}

/** ADR 0056 (décision 27) : le plus ancien message refusé de la conversation, à reprendre dans le composeur. */
export function failedIn(
  queue: readonly QueuedMessage[],
  conversationId: string,
): QueuedMessage | undefined {
  const id = conversationId.toLowerCase()
  return queue.find((item) => item.conversationId === id && item.failure !== null)
}

/** Les messages de la conversation encore à envoyer, dans l'ordre de leur écriture. */
export function waitingIn(
  queue: readonly QueuedMessage[],
  conversationId: string,
): readonly QueuedMessage[] {
  const id = conversationId.toLowerCase()
  return queue.filter((item) => item.conversationId === id && item.failure === null)
}

/** Ce que le fil montre de la file : en attente ou en échec, dans l'ordre. */
export function shownIn(
  queue: readonly QueuedMessage[],
  conversationId: string,
): readonly QueuedMessage[] {
  const id = conversationId.toLowerCase()
  return queue.filter((item) => item.conversationId === id)
}

/** Les conversations qui ont encore un message à envoyer. */
export function waitingConversations(queue: readonly QueuedMessage[]): readonly string[] {
  return [
    ...new Set(queue.filter((item) => item.failure === null).map((item) => item.conversationId)),
  ]
}

export function hasWaiting(queue: readonly QueuedMessage[]): boolean {
  return queue.some((item) => item.failure === null)
}

/**
 * MSG-10, ADR 0056 (décision 8) : hors ligne, le navigateur l'est, ou la connexion temps réel est tombée ; rien ne
 * peut alors partir, et un envoi tenté échouerait avant même la trame.
 */
export function isOffline(online: boolean, connection: RealtimeStatus): boolean {
  return !online || connection === 'cut'
}

/**
 * ADR 0056 (décision 26), maquette Etats : « Hors ligne » si le navigateur l'est, ou si la connexion temps réel est
 * coupée alors qu'un message attend ; une coupure sans file garde « Reconnexion… ». En ligne et connecté, une file qui
 * attend sa prochaine tentative ne montre aucun bandeau.
 */
export function showsOfflineNotice(
  online: boolean,
  connection: RealtimeStatus,
  waiting: boolean,
): boolean {
  return !online || (connection === 'cut' && waiting)
}
