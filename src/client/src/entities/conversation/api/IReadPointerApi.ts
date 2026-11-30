/** Port de `POST /api/v1/conversations/{id}/read` (CNV-08 en P0 : le pointeur seul, ADR 0043 point 8, ADR 0046). */
export interface IReadPointerApi {
  /** 204 ; le serveur ne recule jamais le pointeur. */
  markRead(conversationId: string, upToServerSeq: number): Promise<void>
}
