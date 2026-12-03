import { bytes, list, struct, text, u64, u8, uuid } from './canonical'
import { compareUuids } from './messageFormat'

/** GRP-10 : 1 CREATE, 2 ADD, 3 REMOVE, 4 LEAVE, 5 RENAME (CDC 8.2). */
export type GroupOpType = 1 | 2 | 3 | 4 | 5

/** GRP-10 : champs d'une opération de groupe signée par l'IK de son acteur (CDC 8.2, PROTOCOL.md 12, ADR 0051). */
export interface GroupOpFields {
  readonly conversationId: string
  /** 1 pour CREATE, puis le précédent plus 1. */
  readonly seq: number
  /** `opHash` de l'opération précédente ; 32 zéros pour CREATE. */
  readonly prevHash: Uint8Array
  readonly actorId: string
  readonly actorCertSerial: Uint8Array
  readonly type: GroupOpType
  /** Triées par ordre des octets, sans doublon (ADR 0051, décision 3). */
  readonly targets: readonly string[]
  /** Nom du groupe pour CREATE et RENAME, vide sinon. */
  readonly name: string
  readonly at: number
}

/** Une opération hors de la forme de l'ADR 0051 (décision 3) : jamais encodée, donc jamais signée ni crue. */
export class GroupOpFormatError extends Error {
  override readonly name = 'GroupOpFormatError'
}

/** GRP-01 : 50 membres, créateur compris ; un nom de 1 à 64 points de code. */
const MAX_MEMBERS = 50
const MAX_NAME_CODE_POINTS = 64
const HASH_BYTES = 32

/** ADR 0051, décision 3 : nombre de cibles admis par type. */
const TARGET_BOUNDS: Readonly<Record<GroupOpType, readonly [number, number]>> = {
  1: [2, MAX_MEMBERS],
  2: [1, MAX_MEMBERS - 1],
  3: [1, 1],
  4: [0, 0],
  5: [0, 0],
}

function checkShape(fields: GroupOpFields): void {
  if (
    !Number.isSafeInteger(fields.seq) ||
    fields.seq < 1 ||
    (fields.seq === 1) !== (fields.type === 1)
  ) {
    throw new GroupOpFormatError('opération de groupe : seq vaut 1 pour CREATE seul')
  }
  if (fields.prevHash.length !== HASH_BYTES) {
    throw new GroupOpFormatError('opération de groupe : prevHash fait 32 octets')
  }
  const [low, high] = TARGET_BOUNDS[fields.type]
  if (fields.targets.length < low || fields.targets.length > high) {
    throw new GroupOpFormatError('opération de groupe : nombre de cibles hors des bornes du type')
  }
  fields.targets.forEach((target, i) => {
    const previous = fields.targets[i - 1]
    if (previous !== undefined && compareUuids(previous, target) >= 0) {
      throw new GroupOpFormatError('opération de groupe : cibles non triées ou en double')
    }
  })
  const length = Array.from(fields.name.normalize('NFC')).length
  const named = fields.type === 1 || fields.type === 5
  if (named ? length < 1 || length > MAX_NAME_CODE_POINTS : fields.name !== '') {
    throw new GroupOpFormatError(
      'opération de groupe : nom pour CREATE et RENAME seuls, de 1 à 64 caractères',
    )
  }
  if (!Number.isSafeInteger(fields.at) || fields.at < 0) {
    throw new GroupOpFormatError('opération de groupe : at est un entier de millisecondes')
  }
}

/**
 * Octets signés : `struct("SEAL-groupop-v1", uuid(conversationId), u64(seq), bytes(prevHash), uuid(actorId),
 * bytes(actorCertSerial), u8(type), list(uuid, targets), text(name), u64(at))`. La forme est vérifiée d'abord.
 */
export function encodeGroupOp(fields: GroupOpFields): Uint8Array<ArrayBuffer> {
  checkShape(fields)
  return struct(
    'SEAL-groupop-v1',
    uuid(fields.conversationId),
    u64(fields.seq),
    bytes(fields.prevHash),
    uuid(fields.actorId),
    bytes(fields.actorCertSerial),
    u8(fields.type),
    list(uuid, fields.targets),
    text(fields.name),
    u64(fields.at),
  )
}

/** `opHash = SHA-256(GroupOp)`, que reprend le `prevHash` de l'opération suivante. */
export async function groupOpHash(fields: GroupOpFields): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encodeGroupOp(fields)))
}
