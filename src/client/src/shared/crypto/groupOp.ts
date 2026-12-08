import { fromBase64Url, toBase64Url } from './base64url'
import { bytes, list, struct, text, u64, u8, uuid } from './canonical'
import { verifyCertificate } from './certificate'
import { verifyEd25519 } from './ed25519'
import { type Keyring, signWithIdentity } from './keyring'
import type { KeyStore, ObservedKey } from './keystore'
import { compareUuids } from './messageFormat'
import { uuidV7 } from './sealMessage'
import type { RecipientCertificate } from './receipt'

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

/** ADR 0051, décision 3 : les types d'opération, par leur nom. */
export const GROUP_OP = { CREATE: 1, ADD: 2, REMOVE: 3, LEAVE: 4, RENAME: 5 } as const

/** 32 octets nuls en base64url : le `prevHash` de CREATE. */
export const ZERO_OP_HASH = 'A'.repeat(43)

/** GRP-01 : 50 membres, créateur compris ; un nom de 1 à 64 points de code. */
export const GROUP_MAX_MEMBERS = 50
const MAX_NAME_CODE_POINTS = 64
const HASH_BYTES = 32

/** ADR 0051, décision 3 : nombre de cibles admis par type. */
const TARGET_BOUNDS: Readonly<Record<GroupOpType, readonly [number, number]>> = {
  [GROUP_OP.CREATE]: [2, GROUP_MAX_MEMBERS],
  [GROUP_OP.ADD]: [1, GROUP_MAX_MEMBERS - 1],
  [GROUP_OP.REMOVE]: [1, 1],
  [GROUP_OP.LEAVE]: [0, 0],
  [GROUP_OP.RENAME]: [0, 0],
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

/** GRP-12 : une opération telle que la sert le journal (`GET /ops`, `group.op`), date en millisecondes. */
export interface ServedGroupOp {
  readonly conversationId: string
  readonly seq: number
  readonly actorId: string
  readonly type: GroupOpType
  readonly prevHash: string
  readonly actorCertSerial: string
  readonly targets: readonly string[]
  readonly name: string
  readonly at: number
  readonly signature: string
}

/** Ce que l'acteur signe : tout sauf lui-même, que donne le trousseau ; octets en base64url, comme dans le journal. */
export type GroupOpRequest = Omit<GroupOpFields, 'actorId' | 'actorCertSerial' | 'prevHash'> & {
  readonly actorCertSerial: string
  readonly prevHash: string
}

/** GRP-10, ADR 0051 : l'opération signée par l'IK du trousseau, pour son titulaire. */
export async function signGroupOp(
  keyring: Keyring,
  request: GroupOpRequest,
): Promise<ServedGroupOp> {
  const fields: GroupOpFields = {
    ...request,
    actorId: keyring.userId.toLowerCase(),
    actorCertSerial: fromBase64Url(request.actorCertSerial),
    prevHash: fromBase64Url(request.prevHash),
  }
  const signature = await signWithIdentity(keyring, encodeGroupOp(fields))
  return { ...request, actorId: fields.actorId, signature: toBase64Url(signature) }
}

/**
 * GRP-12, ADR 0051 (décision 8) : la clé qui a signé l'opération, si le certificat qui la vérifie est celui de
 * l'acteur, signé par l'Autorité épinglée, valable et non révoqué à `at` (KEY-14), et si la signature porte sur cette
 * opération ; sinon `null`. L'appelant compare cette clé au registre des contacts : l'Autorité seule ne suffit pas, un
 * serveur compromis pouvant émettre un certificat neuf au nom d'un membre.
 */
export async function verifyGroupOpFrom(
  store: KeyStore,
  op: ServedGroupOp,
  actor: RecipientCertificate,
): Promise<ObservedKey | null> {
  if (
    actor.certificate.serial !== op.actorCertSerial ||
    (actor.revokedAt !== null && actor.revokedAt <= op.at)
  ) {
    return null
  }
  try {
    const verified = await verifyCertificate(store, actor.certificate, op.actorId, op.at, 0)
    const encoded = encodeGroupOp({
      ...op,
      prevHash: fromBase64Url(op.prevHash),
      actorCertSerial: fromBase64Url(op.actorCertSerial),
    })
    return (await verifyEd25519(verified.ikPublic, encoded, fromBase64Url(op.signature)))
      ? { certSerial: verified.serial, ikPublic: verified.ikPublic, notBefore: verified.notBefore }
      : null
  } catch {
    return null
  }
}

/**
 * GRP-12 : l'`opHash` d'une opération servie, en base64url, que le `prevHash` de la suivante doit reprendre ; une forme
 * invalide lève {@link GroupOpFormatError}.
 */
export async function servedGroupOpHash(op: ServedGroupOp): Promise<string> {
  return toBase64Url(
    await groupOpHash({
      ...op,
      prevHash: fromBase64Url(op.prevHash),
      actorCertSerial: fromBase64Url(op.actorCertSerial),
    }),
  )
}

/** UUIDv7 : 10 octets d'aléa, dont les bits de version et de variante sont ensuite fixés. */
const UUID_RANDOM_BYTES = 10

/** ADR 0051, décision 1 : l'identifiant d'un groupe à créer, UUIDv7 daté de `millis`, tiré par le client. */
export function newGroupId(millis: number): string {
  return uuidV7(millis, crypto.getRandomValues(new Uint8Array(UUID_RANDOM_BYTES)))
}
