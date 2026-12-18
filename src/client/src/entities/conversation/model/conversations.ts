import { hasVisibleCharacter, isNameValid } from '@/entities/account/@x/conversation'
import { normalizeSearch } from '@/shared/lib'
import type { Conversation, Member } from '../api/IConversationsApi'
import { GROUP_NAME_MAX_LENGTH, MAX_MEMBERS } from '../config/limits'

/** Le segment ui n'atteint pas api (ADR 0012) : les types lui parviennent par ce modèle. */
export type { Conversation, Member }

/** CNV-01 : l'interlocuteur d'une directe ; absent si son compte n'est plus actif (ADR 0039, point 6). */
export function counterpartOf(conversation: Conversation, me: string): Member | undefined {
  return conversation.type === 'DIRECT'
    ? conversation.members.find((member) => member.userId !== me)
    : undefined
}

/**
 * CNV-04, maquette Conv-Ordinateur (« Camille, Mathis, Inès et vous ») : le prénom de chaque autre membre, dans l'ordre
 * d'arrivée. Le prénom est le premier mot du nom affiché ; s'il ne s'affiche pas (caractère de remplissage, marques
 * seules), le nom entier le remplace (ACC-03).
 */
export function otherFirstNames(conversation: Conversation, me: string): string[] {
  return conversation.members
    .filter((member) => member.userId !== me)
    .map(({ displayName }) => firstNameOf(displayName))
}

/** ACC-03 : le prénom, premier mot du nom affiché ; s'il ne s'affiche pas, le nom entier. */
export function firstNameOf(displayName: string): string {
  const first = displayName.split(/\s+/u)[0] ?? ''
  return hasVisibleCharacter(first) ? first : displayName
}

/** CNV-05 : le membre actif d'identifiant `userId` (casse ignorée), ou rien pour un ancien membre. */
export function memberOf(conversation: Conversation, userId: string): Member | undefined {
  const wanted = userId.toLowerCase()
  return conversation.members.find((member) => member.userId.toLowerCase() === wanted)
}

/** CNV-04, CNV-05 : le prénom d'un membre actif, ou rien pour un ancien membre ou un compte supprimé (ACC-07). */
export function memberFirstName(conversation: Conversation, userId: string): string | undefined {
  const member = memberOf(conversation, userId)
  return member === undefined || member.deleted ? undefined : firstNameOf(member.displayName)
}

/**
 * ACC-07, ADR 0055 (décision 14) : le compte `userId` est-il supprimé ? Un membre actif le dit par `deleted`, un ancien
 * membre par sa période d'appartenance.
 */
export function isDeletedAccount(conversation: Conversation, userId: string): boolean {
  const wanted = userId.toLowerCase()
  return (
    memberOf(conversation, userId)?.deleted === true ||
    conversation.memberships.some(
      (period) => period.deleted && period.userId.toLowerCase() === wanted,
    )
  )
}

/**
 * CNV-04, ACC-07 : le prénom de l'auteur d'un message ; `deletedLabel` (« Compte supprimé ») pour un compte supprimé,
 * rien pour un autre ancien membre (ADR 0055, décision 14).
 */
export function senderFirstName(
  conversation: Conversation,
  userId: string,
  deletedLabel: string,
): string | undefined {
  return isDeletedAccount(conversation, userId)
    ? deletedLabel
    : memberFirstName(conversation, userId)
}

/**
 * CNV-06 : une directe sans interlocuteur prend l'état « Conversation disparue, ou directe sans interlocuteur »
 * d'Etats-Conversations. ACC-07, ADR 0061 (décision 8) : celle d'un compte supprimé reste ouverte, en lecture seule
 * ({@link counterpartDeleted}).
 */
export function hasNoCounterpart(conversation: Conversation, me: string): boolean {
  return conversation.type === 'DIRECT' && counterpartOf(conversation, me) === undefined
}

/**
 * ADR 0061 (décision 3) : l'identifiant d'un ancien membre, tiré du certificat vérifié de son message
 * (`senderUsername`) ; jamais pour un compte supprimé, qui reste « Compte supprimé » (ACC-07, ADR 0055 décision 14).
 */
export function formerMemberUsername(
  conversation: Conversation,
  senderId: string | null,
  senderUsername: string | undefined,
): string | undefined {
  return senderId === null || isDeletedAccount(conversation, senderId) ? undefined : senderUsername
}

/** ADR 0061 (décision 3) : « @identifiant » d'un ancien membre, tel que l'affichent la bulle et l'aperçu. */
export function formerMemberLabel(
  conversation: Conversation,
  senderId: string | null,
  senderUsername: string | undefined,
): string | undefined {
  const username = formerMemberUsername(conversation, senderId, senderUsername)
  return username === undefined ? undefined : `@${username}`
}

/** ACC-07, ADR 0061 (décision 8) : une directe dont l'interlocuteur est supprimé, à relire sans y écrire. */
export function counterpartDeleted(conversation: Conversation, me: string): boolean {
  return conversation.type === 'DIRECT' && counterpartOf(conversation, me)?.deleted === true
}

/**
 * CNV-04 : nom du groupe, ou nom affiché de l'interlocuteur ; une directe sans interlocuteur n'a pas de titre, et celle
 * d'un compte supprimé prend `deletedLabel` (ACC-07, « Compte supprimé »).
 */
export function titleOf(
  conversation: Conversation,
  me: string,
  deletedLabel: string,
): string | undefined {
  if (conversation.type === 'GROUP') {
    return conversation.name ?? undefined
  }
  const counterpart = counterpartOf(conversation, me)
  return counterpart?.deleted === true ? deletedLabel : counterpart?.displayName
}

/**
 * WCAG 4.1.2, CNV-04 : la conversation a un titre ; une directe sans interlocuteur ou un groupe sans nom n'en a pas, et
 * ne s'affiche pas (ADR 0039, point 6). La directe d'un compte supprimé s'intitule « Compte supprimé » (ACC-07).
 */
export function hasTitle(conversation: Conversation, me: string): boolean {
  return conversation.type === 'GROUP'
    ? conversation.name !== null
    : counterpartOf(conversation, me) !== undefined
}

/** CNV-04 : l'instant de la dernière activité, le dernier message ou, sans message, la création. */
function activityOf(conversation: Conversation): number {
  return conversation.lastEnvelope?.serverReceivedAt ?? conversation.createdAt.getTime()
}

/** CNV-04, ADR 0048 : par activité, la plus récente d'abord, puis par identifiant. */
export function sortConversations(conversations: readonly Conversation[]): Conversation[] {
  return [...conversations].sort(
    (a, b) => activityOf(b) - activityOf(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  )
}

/**
 * CNV-10 : recherche côté client sur les noms, normalisés comme 10.3 (étape 1) : nom du groupe, ou identifiant et
 * nom affiché de l'interlocuteur d'une directe. Une saisie vide garde tout.
 */
export function matchConversation(conversation: Conversation, me: string, query: string): boolean {
  const wanted = normalizeSearch(query)
  if (wanted === '') {
    return true
  }
  const counterpart = counterpartOf(conversation, me)
  const names =
    conversation.type === 'GROUP'
      ? [conversation.name ?? '']
      : counterpart && !counterpart.deleted
        ? [counterpart.username, counterpart.displayName]
        : []
  return names.some((name) => normalizeSearch(name).includes(wanted))
}

/** GRP-03 : l'appelant est-il l'administrateur du groupe ? */
export function isAdmin(conversation: Conversation, me: string): boolean {
  return (
    conversation.type === 'GROUP' &&
    conversation.members.some((member) => member.userId === me && member.role === 'ADMIN')
  )
}

/** GRP-03 : seul l'administrateur renomme (ADR 0039, point 3). */
export function canRename(conversation: Conversation, me: string): boolean {
  // CNV-07, ADR 0056 (décision 9) : un groupe quitté se relit seulement.
  return !conversation.left && isAdmin(conversation, me)
}

/** GRP-03 : seul l'administrateur retire un membre, jamais lui-même : il part par « Quitter » (ADR 0039, point 3). */
export function canRemove(conversation: Conversation, me: string, userId: string): boolean {
  return (
    !conversation.left &&
    isAdmin(conversation, me) &&
    userId !== me &&
    conversation.members.some((member) => member.userId === userId)
  )
}

/** GRP-01 : places libres sous les 50 membres actifs. */
export function seatsLeft(conversation: Conversation): number {
  return Math.max(0, MAX_MEMBERS - conversation.members.length)
}

/** GRP-03 : tout membre ajoute ses amis, tant que le groupe n'est pas plein ; une directe ne s'étend pas. */
export function canAdd(conversation: Conversation): boolean {
  return conversation.type === 'GROUP' && !conversation.left && seatsLeft(conversation) > 0
}

/** GRP-03 : tout membre part d'un groupe ; une directe ne se quitte pas (ADR 0039, point 3). */
export function canLeave(conversation: Conversation): boolean {
  return conversation.type === 'GROUP' && !conversation.left
}

/**
 * CNV-07, ADR 0056 (décisions 9 et 24) : le pointeur de lecture et les accusés (DELIVERED, READ) partent d'un membre
 * actif ; le serveur les refuse à un ancien membre, et rien n'est tenté.
 */
export function sendsReadState(conversation: Conversation): boolean {
  return !conversation.left
}

/** GRP-01, ADR 0040 : nom d'un groupe, 1 à 64 points de code après NFC, sous la règle du nom affiché. */
export function isGroupNameValid(raw: string): boolean {
  return isNameValid(raw, GROUP_NAME_MAX_LENGTH)
}
