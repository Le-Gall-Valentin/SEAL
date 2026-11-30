import type { JsonValue, RealtimeEnd, RealtimeEvent } from '@/shared/ws'

/** CDC 12.2 : événements du serveur que le client suit ; `session.revoked` mène à la fin de la session. */
export type { RealtimeEvent }

export interface RealtimeListener {
  readonly onEvent: (event: RealtimeEvent) => void
  /** TRN-15 : chaque (re)connexion confirmée par le serveur, pour relire ce qui a pu être manqué. */
  readonly onOpen: () => void
  /** Session finie (4401, `session.revoked`) ou connexions refusées (4429). */
  readonly onEnd: (reason: RealtimeEnd) => void
  /** ADR 0044 (décision 2) : décide quand rouvrir une connexion tombée ; `resume` rouvre. */
  readonly beforeReconnect: (resume: () => void) => void
  /** ADR 0044 (décision 2) : trois échecs de suite sans réponse ; la session a peut-être fini. */
  readonly onUnreachable: () => void
  /**
   * TRN-15, ADR 0044 (décision 6) : `cut` quand une connexion confirmée tombe, une fois par coupure ; `restored` à la
   * première réponse du serveur qui suit. L'ouverture initiale n'annonce rien.
   */
  readonly onStatus: (status: RealtimeStatusChange) => void
}

/** ADR 0044 (décision 6) : coupure et rétablissement du temps réel. */
export type RealtimeStatusChange = 'cut' | 'restored'

/** TRN-10 : la connexion temps réel de la session ; `connect` rend la fonction qui la ferme. */
export interface IRealtimeApi {
  connect(listener: RealtimeListener): () => void
  /**
   * MSG-27, ADR 0044 : envoie une trame sur la connexion ouverte et rend la charge de son accusé ; échoue sur son
   * `error` (ApiError), sans connexion ouverte, sur une coupure ou après 10 s de silence (NetworkError).
   */
  send(type: string, payload: Record<string, JsonValue>, replyType?: string): Promise<JsonValue>
}
