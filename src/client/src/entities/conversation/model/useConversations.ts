import { type QueryClient, useQuery } from '@tanstack/react-query'
import { allPages } from '@/shared/lib'
import type { Conversation } from '../api/IConversationsApi'
import { sortConversations } from './conversations'
import { useConversationsApi } from './conversationsPort'

/** Racine des clés des conversations : une action relit la liste et le détail (ADR 0041, point 8). */
export const CONVERSATIONS_ROOT_KEY = ['conversations'] as const
export const CONVERSATIONS_KEY = ['conversations', 'list'] as const
export const conversationKey = (id: string) => ['conversations', 'detail', id] as const

/** CNV-04 : toutes les conversations actives, toutes pages lues, triées (ADR 0041, point 2). */
export function useConversations() {
  const api = useConversationsApi()
  return useQuery({
    queryKey: CONVERSATIONS_KEY,
    queryFn: async ({ signal }) =>
      sortConversations(await allPages((after) => api.list(after, signal))),
    // ADR 0041 (point 8) : relue au retour du focus, explicitement, quel que soit le réglage commun.
    refetchOnWindowFocus: true,
  })
}

/** CNV-06 : la conversation ouverte ; rien à lire sans identifiant. */
export function useConversation(id: string | null) {
  const api = useConversationsApi()
  return useQuery({
    queryKey: conversationKey(id ?? ''),
    queryFn: ({ signal }) => api.get(id ?? '', signal),
    enabled: id !== null,
    refetchOnWindowFocus: true,
  })
}

/** ADR 0041 (point 8) : après chaque action, la liste et le détail sont relus. */
export function invalidateConversations(client: QueryClient): Promise<void> {
  return client.invalidateQueries({ queryKey: CONVERSATIONS_ROOT_KEY })
}

/**
 * ADR 0043, ADR 0044 (décision 1) : une trame ou une reconnexion rend la liste et le détail périmés, sans requête ; ils sont
 * relus au prochain affichage, au retour du focus ou par {@link refetchConversations}.
 */
export function markConversationsStale(client: QueryClient): Promise<void> {
  return client.invalidateQueries({ queryKey: CONVERSATIONS_ROOT_KEY, refetchType: 'none' })
}

/**
 * ADR 0044 (décision 1) : relit ceux qui sont affichés et périmés. Une lecture déjà en cours, partie avant la trame,
 * est relancée : son résultat serait antérieur au changement annoncé. La garde d'activité regroupe les rafales.
 */
export function refetchConversations(client: QueryClient): Promise<void> {
  return client.refetchQueries({ queryKey: CONVERSATIONS_ROOT_KEY, type: 'active', stale: true })
}

/** La vue que rend une action (ajout, renommage) remplace le détail, sans attendre la relecture. */
export function storeConversation(client: QueryClient, conversation: Conversation): void {
  client.setQueryData(conversationKey(conversation.id), conversation)
}

/** MSG-27 : un message relayé par `msg.new`, la date en millisecondes, l'enveloppe opaque. */
export interface IncomingMessage {
  readonly conversationId: string
  readonly serverSeq: number
  readonly serverReceivedAt: number
  readonly envelope: Readonly<Record<string, unknown>>
  /** NR-03 : jeton d'horodatage, opaque ici comme l'enveloppe, lu par la vérification (ADR 0049). */
  readonly timestampToken?: Readonly<Record<string, unknown>>
}

function withMessage(
  conversation: Conversation,
  message: IncomingMessage,
  countsAsUnread: boolean,
): Conversation {
  if (message.serverSeq <= (conversation.lastEnvelope?.serverSeq ?? 0)) {
    return conversation
  }
  // ADR 0046 décision 10 : `lastServerSeq` borne les périodes d'appartenance lues ; il ne bouge qu'avec elles, pour
  // qu'un message d'un membre arrivé depuis reste à relire (`stale`) plutôt que mal adressé.
  return {
    ...conversation,
    lastEnvelope: {
      serverSeq: message.serverSeq,
      serverReceivedAt: message.serverReceivedAt,
      envelope: message.envelope,
      ...(message.timestampToken === undefined ? {} : { timestampToken: message.timestampToken }),
    },
    unreadCount: conversation.unreadCount + (countsAsUnread ? 1 : 0),
  }
}

/** ACC-05 : une conversation de la liste lue, sans requête ; `undefined` si la liste n'est pas lue ou ne l'a pas. */
export function cachedConversation(client: QueryClient, id: string): Conversation | undefined {
  return client
    .getQueryData<Conversation[]>(CONVERSATIONS_KEY)
    ?.find((conversation) => conversation.id === id)
}

/**
 * CNV-04, MSG-27, AUTH-52 : `msg.new` devient le dernier message de sa conversation, compte un non-lu s'il vient d'un
 * autre et remonte la conversation, sans requête. Rend `false` si la conversation n'est pas dans la liste lue : elle est
 * alors à relire.
 */
export function recordIncomingMessage(
  client: QueryClient,
  message: IncomingMessage,
  countsAsUnread: boolean,
): boolean {
  const list = client.getQueryData<Conversation[]>(CONVERSATIONS_KEY)
  if (list?.some((conversation) => conversation.id === message.conversationId) !== true) {
    return false
  }
  client.setQueryData<Conversation[]>(CONVERSATIONS_KEY, (current) =>
    current === undefined
      ? current
      : sortConversations(
          current.map((conversation) =>
            conversation.id === message.conversationId
              ? withMessage(conversation, message, countsAsUnread)
              : conversation,
          ),
        ),
  )
  client.setQueryData<Conversation>(conversationKey(message.conversationId), (current) =>
    current === undefined ? current : withMessage(current, message, countsAsUnread),
  )
  return true
}

/**
 * ADR 0046 décision 3 : un envoi accusé avance le dernier `senderSeq` du lecteur dans la vue en cache (détail et liste),
 * pour qu'un envoi après un remontage ne réserve pas un numéro déjà pris (DUPLICATE_MESSAGE).
 */
export function recordSentSeq(client: QueryClient, id: string, senderSeq: number): void {
  const advance = (conversation: Conversation): Conversation =>
    (conversation.lastSenderSeq ?? 0) >= senderSeq
      ? conversation
      : { ...conversation, lastSenderSeq: senderSeq }
  client.setQueryData<Conversation[]>(CONVERSATIONS_KEY, (list) =>
    list?.map((conversation) => (conversation.id === id ? advance(conversation) : conversation)),
  )
  client.setQueryData<Conversation>(conversationKey(id), (conversation) =>
    conversation === undefined ? conversation : advance(conversation),
  )
}
