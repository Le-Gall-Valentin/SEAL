import type { GroupOpBody } from '@/entities/conversation'

/** Port de la suppression du compte (ACC-07, ADR 0055, décisions 7 et 10). */
export interface IDeleteAccountApi {
  /** POST /auth/reauth : le mot de passe de Dialogue-Suppression ouvre le mode sudo. */
  reauthenticate(password: string): Promise<void>
  /** Les groupes dont le compte est membre actif, toutes pages lues. */
  activeGroups(me: string): Promise<readonly string[]>
  /** POST /conversations/{id}/leave, avec l'opération LEAVE signée (GRP-03, GRP-10). */
  leave(conversationId: string, op: GroupOpBody): Promise<void>
  /** DELETE /account (`username`) : 204, 409 STALE_GROUP_STATE tant qu'un groupe reste. */
  deleteAccount(username: string): Promise<void>
  /** Quitte l'application vers /connexion, en rechargeant : rien ne reste en mémoire. */
  leaveApp(): void
}
