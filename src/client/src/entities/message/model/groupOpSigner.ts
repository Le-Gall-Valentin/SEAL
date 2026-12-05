import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { GroupOpBody } from '@/entities/conversation/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import {
  GROUP_OP,
  type GroupOpRequest,
  type GroupOpType,
  type KeyStore,
  newGroupId,
  ownCertificateSerial,
  type ServedGroupOp,
  servedGroupOpHash,
  signGroupOp,
  ZERO_OP_HASH,
} from '@/shared/crypto'
import { ApiError, useClock } from '@/shared/lib'
import type { IMessagesApi } from '../api/IMessagesApi'
import { replayGroup } from './groupChain'
import { type GroupStanding, groupOpsKey, groupVerdictKey, readGroupOps } from './groupOpsCache'
import { useMessagesApi } from './messagesPort'

/** GRP-13 : aucune opération ne se signe sans trousseau ni certificat, ou sur un journal qui ne se rejoue pas. */
export class GroupActionUnavailable extends Error {
  override readonly name = 'GroupActionUnavailable'
}

/** Ce que la signature d'une opération lit ; tout se remplace dans les tests. */
export interface SignerDeps {
  readonly client: QueryClient
  readonly api: IMessagesApi
  readonly store: KeyStore
  readonly now: () => number
  /** ADR 0053 (décision 5) : combien attendre le verdict d'une tête relue, en millisecondes (5 s par défaut). */
  readonly verifiedWait?: number
}

/** ADR 0053 (décision 5) : l'attente du verdict d'une tête relue, en millisecondes. */
const VERIFIED_WAIT = 5_000

/** GRP-11 : une opération périmée se recalcule et se renvoie trois fois au plus. */
const MAX_STALE_RETRIES = 3

function bodyOf(op: ServedGroupOp): GroupOpBody {
  return {
    seq: op.seq,
    prevHash: op.prevHash,
    actorCertSerial: op.actorCertSerial,
    at: new Date(op.at).toISOString(),
    signature: op.signature,
  }
}

/** Les identifiants en minuscules : leur ordre de chaînes est celui des octets (ADR 0051, décision 3). */
function sorted(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.toLowerCase()))].sort()
}

async function sign(
  deps: SignerDeps,
  me: string,
  request: Omit<GroupOpRequest, 'actorCertSerial'>,
): Promise<ServedGroupOp> {
  const keyring = await deps.store.loadKeyring(me)
  const serial = await ownCertificateSerial(deps.store, me)
  if (keyring === undefined || serial === undefined) {
    throw new GroupActionUnavailable('opération de groupe : trousseau ou certificat absent')
  }
  return signGroupOp(keyring, { ...request, actorCertSerial: serial })
}

/** La tête relue : `seq` et `opHash` de la dernière opération servie. */
interface Head {
  readonly seq: number
  readonly opHash: string
}

/**
 * ADR 0053 (décision 5) : la tête du journal relu est-elle celle du dernier verdict « vérifié », même `seq` et même
 * `opHash`, au plus tard après `wait` millisecondes ?
 */
function verifiedHead(
  client: QueryClient,
  conversationId: string,
  head: Head,
  wait: number,
): Promise<boolean> {
  const reached = () => {
    const standing = client.getQueryData<GroupStanding>(groupVerdictKey(conversationId))
    return (
      standing?.state === 'verified' && standing.seq === head.seq && standing.opHash === head.opHash
    )
  }
  if (reached()) {
    return Promise.resolve(true)
  }
  return new Promise<boolean>((resolve) => {
    const stop = client.getQueryCache().subscribe(() => {
      if (reached()) {
        clearTimeout(timer)
        stop()
        resolve(true)
      }
    })
    const timer = setTimeout(() => {
      stop()
      resolve(false)
    }, wait)
  })
}

/**
 * GRP-10, GRP-11 : l'opération qui suit le journal relu (après le dernier `seq` en cache), signée par l'IK du trousseau.
 * Le journal se rejoue d'abord : sur une chaîne cassée, rien ne se signe, sauf LEAVE, qui suit la dernière opération
 * servie pour sortir d'un groupe compromis (ADR 0053, décision 4). Avec `verified`, la tête relue doit être celle d'un
 * verdict « vérifié » (ADR 0053, décision 5) : après un `STALE_GROUP_STATE`, le signataire attend que le journal relu
 * soit vérifié avant de recalculer. La confiance de chaque opération reste celle de {@link useGroupJournal}.
 */
export async function signNext(
  deps: SignerDeps,
  me: string,
  conversationId: string,
  type: Exclude<GroupOpType, typeof GROUP_OP.CREATE>,
  targets: readonly string[],
  name: string,
  verified = false,
): Promise<GroupOpBody> {
  const ops = await readGroupOps(
    deps.client,
    deps.api,
    conversationId,
    new AbortController().signal,
  )
  // A10, ADR 0053 (décision 5) : la lecture ne fait que prolonger le cache ; une lecture plus courte (group.op arrivé
  // pendant elle) ou d'autre contenu ne remplace jamais le journal que le hook a jugé.
  deps.client.setQueryData<readonly ServedGroupOp[]>(groupOpsKey(conversationId), (current) =>
    current === undefined ||
    (ops.length > current.length && current.every((op, i) => op === ops[i]))
      ? ops
      : current,
  )
  let head: Head | undefined
  try {
    const last = (await replayGroup(ops, conversationId)).at(-1)
    head = last === undefined ? undefined : { seq: last.seq, opHash: last.opHash }
  } catch {
    const served = ops.at(-1)
    if (type !== GROUP_OP.LEAVE || served === undefined) {
      throw new GroupActionUnavailable('opération de groupe : journal qui ne se rejoue pas')
    }
    head = { seq: served.seq, opHash: await servedGroupOpHash(served) }
  }
  if (head === undefined) {
    throw new GroupActionUnavailable('opération de groupe : journal vide')
  }
  const wait = deps.verifiedWait ?? VERIFIED_WAIT
  if (verified && !(await verifiedHead(deps.client, conversationId, head, wait))) {
    throw new GroupActionUnavailable('opération de groupe : journal relu pas encore vérifié')
  }
  return bodyOf(
    await sign(deps, me, {
      conversationId: conversationId.toLowerCase(),
      seq: head.seq + 1,
      prevHash: head.opHash,
      type,
      targets: sorted(targets),
      name: name.normalize('NFC'),
      at: deps.now(),
    }),
  )
}

/**
 * GRP-10, GRP-11, ADR 0052 (décision 5) : une action sur un groupe existant, signée sur le journal relu et rejouée sur
 * état périmé. Ajout, retrait et renommage exigent que l'ouverture du groupe l'ait vérifié ; le départ reste permis,
 * pour sortir d'un groupe compromis.
 */
export function signedAction<T>(
  deps: SignerDeps,
  me: string,
  conversationId: string,
  type: Exclude<GroupOpType, typeof GROUP_OP.CREATE>,
  targets: readonly string[],
  name: string,
  send: (op: GroupOpBody) => Promise<T>,
): Promise<T> {
  const standing = deps.client.getQueryData<GroupStanding>(groupVerdictKey(conversationId))
  const leaving = type === GROUP_OP.LEAVE
  if (!leaving && standing?.state !== 'verified') {
    return Promise.reject(new GroupActionUnavailable('opération de groupe : groupe non vérifié'))
  }
  return withFreshOp(async () =>
    send(await signNext(deps, me, conversationId, type, targets, name, !leaving)),
  )
}

/** GRP-11 : `attempt` rejoué tant qu'il échoue sur `STALE_GROUP_STATE`, trois fois au plus. */
export async function withFreshOp<T>(attempt: () => Promise<T>): Promise<T> {
  for (let retries = 0; ; retries += 1) {
    try {
      return await attempt()
    } catch (error) {
      if (
        retries >= MAX_STALE_RETRIES ||
        !(error instanceof ApiError) ||
        error.code !== 'STALE_GROUP_STATE'
      ) {
        throw error
      }
    }
  }
}

/**
 * GRP-10, ADR 0051 (décision 1) : CREATE signé avec un identifiant neuf, tous les membres initiaux et le créateur ;
 * un identifiant déjà pris (`STALE_GROUP_STATE`) en fait tirer un autre.
 */
export function signCreate<T>(
  deps: SignerDeps,
  me: string,
  memberIds: readonly string[],
  name: string,
  send: (conversationId: string, op: GroupOpBody) => Promise<T>,
): Promise<T> {
  return withFreshOp(async () => {
    const conversationId = newGroupId(deps.now())
    const op = await sign(deps, me, {
      conversationId,
      seq: 1,
      prevHash: ZERO_OP_HASH,
      type: GROUP_OP.CREATE,
      targets: sorted([...memberIds, me]),
      name: name.normalize('NFC'),
      at: deps.now(),
    })
    return send(conversationId, bodyOf(op))
  })
}

/** GRP-10, GRP-11 : les actions de groupe signées par le compte `me`, rejouées sur état périmé (ADR 0051). */
export interface IGroupOpSigner {
  /** Une action sur un groupe existant, signée sur le journal relu ; `send` la transmet avec sa route. */
  act<T>(
    me: string,
    conversationId: string,
    type: Exclude<GroupOpType, typeof GROUP_OP.CREATE>,
    targets: readonly string[],
    name: string,
    send: (op: GroupOpBody) => Promise<T>,
  ): Promise<T>
  /** CREATE, avec un identifiant neuf tiré à chaque essai. */
  create<T>(
    me: string,
    memberIds: readonly string[],
    name: string,
    send: (conversationId: string, op: GroupOpBody) => Promise<T>,
  ): Promise<T>
}

/** Le signataire réel, lié au cache, au port des messages, au trousseau et à l'horloge de l'application. */
export function useGroupOpSigner(): IGroupOpSigner {
  const client = useQueryClient()
  const api = useMessagesApi()
  const store = useKeyStore()
  const clock = useClock()
  return useMemo(() => {
    const deps: SignerDeps = { client, api, store, now: () => clock.now() }
    return {
      act: (me, conversationId, type, targets, name, send) =>
        signedAction(deps, me, conversationId, type, targets, name, send),
      create: (me, memberIds, name, send) => signCreate(deps, me, memberIds, name, send),
    }
  }, [client, api, store, clock])
}
