// API croisée de conversation pour l'entité message (ADR 0012, ADR 0047) : les périodes d'appartenance de la vue, que
// la réception juge à l'étape 8 de 7.7 (ADR 0046), et ses membres, que le journal de groupe signé doit redonner
// (GRP-13, ADR 0051).
export type { GroupOpBody, Member, MembershipPeriod } from '../api/IConversationsApi'
