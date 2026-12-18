import {
  GROUP_MAX_MEMBERS,
  GROUP_OP,
  GroupOpFormatError,
  type ServedGroupOp,
  servedGroupOpHash,
  ZERO_OP_HASH,
} from '@/shared/crypto'

/** GRP-13 : la raison d'un refus : forme de l'opération, chaînage, ou droits de GRP-03. */
export type GroupChainFault = 'shape' | 'chain' | 'rights'

/** GRP-13 : une opération que la chaîne refuse ; le groupe est alors « intégrité compromise ». */
export class GroupChainError extends Error {
  override readonly name = 'GroupChainError'
  readonly fault: GroupChainFault

  constructor(fault: GroupChainFault, message: string) {
    super(message)
    this.fault = fault
  }
}

/**
 * GRP-12 : l'état d'un groupe déduit de son journal signé (ADR 0051) ; mêmes règles que le serveur (`GroupJournal`)
 * et que le générateur de vecteurs.
 */
export interface GroupState {
  readonly conversationId: string
  readonly seq: number
  /** `opHash` de la dernière opération, en base64url : le `prevHash` de la suivante. */
  readonly opHash: string
  /** Chaque membre actif et le `seq` de sa dernière arrivée. */
  readonly arrivals: ReadonlyMap<string, number>
  /** `null` quand le dernier membre est parti. */
  readonly admin: string | null
  readonly name: string
  /** ADR 0061 (décision 7) : le membre que cette opération retire (REMOVE) ; absent sinon. */
  readonly removed?: string
}

/** 32 octets nuls en base64url : le `prevHash` de CREATE. */

/** GRP-01 : 50 membres, créateur compris. */

/** ADR 0051, décision 6 : l'arrivée au plus petit `seq`, puis le plus petit identifiant (ordre des octets). */
function successor(arrivals: ReadonlyMap<string, number>): string | null {
  let best: [string, number] | null = null
  for (const entry of arrivals) {
    if (best === null || entry[1] < best[1] || (entry[1] === best[1] && entry[0] < best[0])) {
      best = entry
    }
  }
  return best?.[0] ?? null
}

/**
 * GRP-12, GRP-13 : l'état après `op`, qui doit suivre `state` (`null` avant CREATE) ; sinon {@link GroupChainError}.
 * La signature se vérifie à part ({@link verifyGroupOpFrom}) : ici, la forme, le chaînage puis les droits. Les
 * identifiants se comparent en minuscules : leur ordre de chaînes est alors celui des octets.
 */
export async function applyGroupOp(
  state: GroupState | null,
  op: ServedGroupOp,
): Promise<GroupState> {
  let opHash: string
  try {
    opHash = await servedGroupOpHash(op)
  } catch (error) {
    if (error instanceof GroupOpFormatError) {
      throw new GroupChainError('shape', error.message)
    }
    throw error
  }
  const conversationId = op.conversationId.toLowerCase()
  const chained =
    state === null
      ? op.seq === 1 && op.prevHash === ZERO_OP_HASH
      : op.seq === state.seq + 1 &&
        op.prevHash === state.opHash &&
        conversationId === state.conversationId
  if (!chained) {
    throw new GroupChainError('chain', 'opération qui ne suit pas la précédente')
  }
  const actor = op.actorId.toLowerCase()
  const targets = op.targets.map((target) => target.toLowerCase())
  const arrivals = new Map(state?.arrivals ?? [])
  let admin = state?.admin ?? null
  let name = state?.name ?? ''
  let removed: string | undefined
  const refuse = (message: string): never => {
    throw new GroupChainError('rights', message)
  }
  switch (op.type) {
    case GROUP_OP.CREATE:
      if (state !== null || !targets.includes(actor)) {
        refuse('CREATE : le créateur fait partie des membres initiaux')
      }
      targets.forEach((target) => arrivals.set(target, op.seq))
      admin = actor
      name = op.name.normalize('NFC')
      break
    case GROUP_OP.ADD:
      if (!arrivals.has(actor) || targets.some((target) => arrivals.has(target))) {
        refuse('ADD : par un membre, d’arrivants qui ne le sont pas')
      }
      if (arrivals.size + targets.length > GROUP_MAX_MEMBERS) {
        refuse('ADD : 50 membres au plus')
      }
      targets.forEach((target) => arrivals.set(target, op.seq))
      break
    case GROUP_OP.REMOVE: {
      const target = targets[0] ?? ''
      if (actor !== admin || target === actor || !arrivals.has(target)) {
        refuse('REMOVE : l’administrateur retire un autre membre actif')
      }
      arrivals.delete(target)
      removed = target
      break
    }
    case GROUP_OP.LEAVE:
      if (!arrivals.delete(actor)) {
        refuse('LEAVE : par un membre')
      }
      if (admin === actor) {
        admin = successor(arrivals)
      }
      break
    case GROUP_OP.RENAME:
      if (actor !== admin) {
        refuse('RENAME : par l’administrateur')
      }
      name = op.name.normalize('NFC')
      break
  }
  return {
    conversationId,
    seq: op.seq,
    opHash,
    arrivals,
    admin,
    name,
    ...(removed === undefined ? {} : { removed }),
  }
}

/**
 * CNV-07, ADR 0061 (décision 7) : comment `userId` a quitté le groupe, d'après le journal vérifié : « removed » si son
 * dernier départ est un REMOVE, « left » si c'est un LEAVE, `null` s'il est encore membre ou n'y figure pas.
 */
export function departureOf(
  history: readonly GroupState[],
  userId: string,
): 'left' | 'removed' | null {
  const wanted = userId.toLowerCase()
  let departure: 'left' | 'removed' | null = null
  history.forEach((state, index) => {
    const before = history[index - 1]
    if (before?.arrivals.has(wanted) === true && !state.arrivals.has(wanted)) {
      departure = state.removed === wanted ? 'removed' : 'left'
    } else if (state.arrivals.has(wanted)) {
      departure = null
    }
  })
  return departure
}

/**
 * ADR 0052 (décision 2) : de combien `at` peut reculer d'une opération à la suivante. Le serveur borne chaque `at` à
 * ±5 minutes de son horloge (GRP-10) et sérialise les opérations : une chaîne honnête ne recule jamais de plus de 10.
 */
const AT_BACKWARD_TOLERANCE = 10 * 60_000

/** ADR 0053 (décision 1) : la date d'un UUIDv7, ses 48 premiers bits en millisecondes (RFC 9562). */
function uuidV7Time(id: string): number {
  return Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16)
}

/**
 * GRP-12 : l'état après chaque opération d'une chaîne entière, depuis CREATE, pour la conversation `conversationId` :
 * le journal valide d'un autre groupe, servi pour celle-ci, est refusé. Un serveur ne date pas librement les
 * opérations (ADR 0052 décision 2, ADR 0053 décision 1) : CREATE tombe à 10 minutes au plus de la date de l'identifiant
 * du groupe, aucune opération n'est antérieure à CREATE de plus de 10 minutes, et `at` ne recule pas de plus de
 * 10 minutes d'une opération à la suivante. Vide ou cassée, {@link GroupChainError}.
 */
export async function replayGroup(
  ops: readonly ServedGroupOp[],
  conversationId: string,
): Promise<readonly GroupState[]> {
  if (ops.length === 0) {
    throw new GroupChainError('chain', 'journal vide : aucun CREATE')
  }
  const create = ops[0]
  if (create?.conversationId.toLowerCase() !== conversationId.toLowerCase()) {
    throw new GroupChainError('chain', 'journal d’une autre conversation')
  }
  if (Math.abs(create.at - uuidV7Time(conversationId)) > AT_BACKWARD_TOLERANCE) {
    throw new GroupChainError('chain', 'CREATE daté loin de l’identifiant du groupe')
  }
  const states: GroupState[] = []
  let state: GroupState | null = null
  let previousAt: number | null = null
  for (const op of ops) {
    if (
      op.at < create.at - AT_BACKWARD_TOLERANCE ||
      (previousAt !== null && op.at < previousAt - AT_BACKWARD_TOLERANCE)
    ) {
      throw new GroupChainError('chain', 'at qui recule de plus de 10 minutes')
    }
    previousAt = op.at
    state = await applyGroupOp(state, op)
    states.push(state)
  }
  return states
}
