import type { QueryClient } from '@tanstack/react-query'
import type { ServedGroupOp } from '@/shared/crypto'
import type { IMessagesApi } from '../api/IMessagesApi'
import { parseRelayedGroupOp } from '../api/messagesApi'
import type { GroupVerdict } from './useGroupJournal'

/** GRP-12 : le journal signé d'un groupe, en cache de requêtes, par `seq` croissant. */
export function groupOpsKey(conversationId: string) {
  return ['group-ops', conversationId.toLowerCase()] as const
}

/**
 * GRP-13, ADR 0051 (décision 11), ADR 0052 (décision 5) : ce que l'ouverture d'un groupe a établi de son journal :
 * l'état du verdict, et les membres du journal quand il se rejoue (sinon `null`).
 */
export interface GroupStanding {
  readonly state: GroupVerdict['state']
  readonly members: readonly string[] | null
  /** ADR 0053 (décision 5) : le `seq` de la tête vérifiée, ou `null` hors du verdict « vérifié ». */
  readonly seq: number | null
  /** ADR 0053 (décision 5) : l'`opHash` de cette tête, ou `null`. */
  readonly opHash: string | null
}

/** A10 : 200 pages de 50 opérations, bien au-delà d'un journal réel (comme `allPages`). */
const MAX_PAGES = 200

/** La clé du {@link GroupStanding} d'un groupe. */
export function groupVerdictKey(conversationId: string) {
  return ['group-verdict', conversationId.toLowerCase()] as const
}

/** TRN-15 : un groupe de 50 membres ne produit pas plus d'opérations pendant une lecture. */
const BUFFERED_MAX = 100

const BUFFERS = new WeakMap<QueryClient, Map<string, ServedGroupOp[]>>()

function buffersOf(client: QueryClient): Map<string, ServedGroupOp[]> {
  let buffers = BUFFERS.get(client)
  if (buffers === undefined) {
    buffers = new Map()
    BUFFERS.set(client, buffers)
  }
  return buffers
}

/** Les opérations de `added` qui suivent `known`, sans doublon, par `seq` croissant. */
function appended(
  known: readonly ServedGroupOp[],
  added: readonly ServedGroupOp[],
): ServedGroupOp[] {
  const result = [...known]
  for (const op of [...added].sort((a, b) => a.seq - b.seq)) {
    if (op.seq === (result.at(-1)?.seq ?? 0) + 1) {
      result.push(op)
    }
  }
  return result
}

/**
 * GRP-12 : le journal, lu page par page après le dernier `seq` déjà en cache (la chaîne entière à la première lecture),
 * puis complété des opérations relayées pendant la lecture. La vérification de la chaîne se fait à part.
 */
export async function readGroupOps(
  client: QueryClient,
  api: IMessagesApi,
  conversationId: string,
  signal: AbortSignal,
): Promise<readonly ServedGroupOp[]> {
  const key = groupOpsKey(conversationId)
  let ops = [...(client.getQueryData<readonly ServedGroupOp[]>(key) ?? [])]
  let after = ops.at(-1)?.seq ?? 0
  for (let pages = 0; ; pages++) {
    // A10, ADR 0053 (décision 8) : un curseur qui n'avance pas, ou des pages sans fin, arrêtent la lecture.
    if (pages >= MAX_PAGES) {
      throw new Error('GRP-12 : journal de groupe trop long')
    }
    const page = await api.groupOps(conversationId, after, signal)
    ops = appended(ops, page.items)
    if (page.next === null) {
      break
    }
    if (page.next <= after) {
      throw new Error('GRP-12 : curseur du journal qui n’avance pas')
    }
    after = page.next
  }
  const buffers = buffersOf(client)
  const waiting = buffers.get(key[1]) ?? []
  buffers.delete(key[1])
  return appended(ops, waiting)
}

/**
 * GRP-10, ADR 0051 (décision 5) : une opération relayée par `group.op`, lue strictement. Elle s'ajoute au journal en
 * cache si elle suit la dernière ; un doublon est ignoré ; un trou rend le journal à relire (à la prochaine action,
 * AUTH-52). Pendant la première lecture, elle attend d'y être fusionnée. Rend sa conversation, ou `null` hors schéma.
 */
export function receiveGroupOp(client: QueryClient, relayed: unknown): string | null {
  const op = parseRelayedGroupOp(relayed)
  if (op === null) {
    return null
  }
  const key = groupOpsKey(op.conversationId)
  const known = client.getQueryData<readonly ServedGroupOp[]>(key)
  if (known === undefined) {
    if (client.getQueryState(key)?.fetchStatus === 'fetching') {
      const buffers = buffersOf(client)
      buffers.set(key[1], [...(buffers.get(key[1]) ?? []), op].slice(-BUFFERED_MAX))
    }
    return key[1]
  }
  const last = known.at(-1)?.seq ?? 0
  if (op.seq === last + 1) {
    client.setQueryData<readonly ServedGroupOp[]>(key, [...known, op])
  } else if (op.seq > last + 1) {
    void client.invalidateQueries({ queryKey: key, refetchType: 'none' })
  }
  return key[1]
}

/** ADR 0051 (décision 9) : un message au-delà du journal connu le rend à relire, à la prochaine action (AUTH-52). */
export function markGroupOpsStale(client: QueryClient, conversationId: string): Promise<void> {
  return client.invalidateQueries({ queryKey: groupOpsKey(conversationId), refetchType: 'none' })
}
