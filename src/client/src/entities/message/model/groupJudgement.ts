import type { GroupHead, ServedGroupOp } from '@/shared/crypto'
import { GroupChainError, type GroupChainFault, type GroupState, replayGroup } from './groupChain'
import type { GroupOpTrust } from './groupTrust'

/**
 * Ce que le journal établit avant la comparaison à la vue du serveur (GRP-12, GRP-13) :
 * - `trusted` : chaque opération est crue, la chaîne se rejoue et contient la tête retenue ;
 * - `key_changed` : un acteur a signé par une clé qui attend l'acceptation (KEY-51) ;
 * - `compromised` : signature, forme, chaînage ou droit.
 */
export type JournalJudgement =
  | { readonly kind: 'trusted'; readonly history: readonly GroupState[] }
  | { readonly kind: 'key_changed'; readonly userId: string }
  | { readonly kind: 'compromised'; readonly reason: GroupChainFault | 'signature' }

export interface JudgementDeps {
  /** La confiance dans une opération (certificat, signature, registre) ; rejette si une lecture attend une action. */
  readonly trust: (op: ServedGroupOp) => Promise<GroupOpTrust>
  readonly conversationId: string
  /** ADR 0053 (décision 1) : la dernière tête vérifiée, retenue par le trousseau, ou rien. */
  readonly head?: GroupHead | undefined
}

/**
 * GRP-12, GRP-13, ADR 0051 (décision 9), ADR 0053 (décision 1) : le journal d'un groupe jugé depuis CREATE, sans
 * React ni réseau. La chaîne doit se rejouer avec les règles de 8.2 et contenir la dernière tête vérifiée (un journal
 * qui l'a perdue, ou plus court qu'elle, est cassé), puis chaque opération être crue.
 */
export async function judgeJournal(
  deps: JudgementDeps,
  chain: readonly ServedGroupOp[],
): Promise<JournalJudgement> {
  // ADR 0053 (décision 1) : forme, chaînage, droits et tête retenue d'abord : un journal cassé ne fait juger, ni
  // inscrire au registre, aucune de ses clés.
  let history: readonly GroupState[]
  try {
    history = await replayGroup(chain, deps.conversationId)
  } catch (error) {
    if (error instanceof GroupChainError) {
      return { kind: 'compromised', reason: error.fault }
    }
    throw error
  }
  const head = deps.head
  if (head !== undefined && history[head.seq - 1]?.opHash !== head.opHash) {
    return { kind: 'compromised', reason: 'chain' }
  }
  for (const op of chain) {
    const trust = await deps.trust(op)
    if (trust === 'untrusted') {
      return { kind: 'compromised', reason: 'signature' }
    }
    if (trust === 'key_changed') {
      return { kind: 'key_changed', userId: op.actorId.toLowerCase() }
    }
  }
  return { kind: 'trusted', history }
}
