import type { Conversation } from '@/entities/conversation'
import type { GroupVerdict } from '@/entities/message'
import type { SendTarget } from './sendMessage'

/**
 * CDC 7.5 étape 1 : la conversation telle que l'envoi la lit (membres actifs, dernier `senderSeq`). En groupe, les
 * membres et `groupSeq` viennent du journal signé vérifié ; tant qu'il ne l'est pas, `groupSeq` vaut 0 et rien ne part
 * (GRP-12, GRP-13, ADR 0051).
 */
export function targetOf(conversation: Conversation, journal: GroupVerdict): SendTarget {
  const base = {
    id: conversation.id,
    type: conversation.type,
    lastSenderSeq: conversation.lastSenderSeq,
  }
  if (conversation.type === 'DIRECT') {
    return { ...base, memberIds: conversation.members.map((member) => member.userId), groupSeq: 0 }
  }
  return journal.state === 'verified'
    ? { ...base, memberIds: [...journal.group.arrivals.keys()], groupSeq: journal.group.seq }
    : { ...base, memberIds: [], groupSeq: 0 }
}

/**
 * GRP-12, ADR 0056 (décision 31) : la cible se lit dès que le journal d'un groupe n'est plus en vérification ; avant,
 * un envoi échouerait avant sa trame, et le texte attend dans la file. Une directe n'a pas de journal.
 */
export function targetReady(type: Conversation['type'], journal: GroupVerdict): boolean {
  return type === 'DIRECT' || journal.state !== 'pending'
}
