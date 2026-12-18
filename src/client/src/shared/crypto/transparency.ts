import { fromBase64Url, toBase64Url } from './base64url'
import { bytes, struct, u64 } from './canonical'
import { verifyEd25519 } from './ed25519'
import { encodeCertificate } from './identity'
import {
  type KeyStore,
  loadTransparencyHead,
  type StoredCertificate,
  swapTransparencyHead,
} from './keystore'

/** KEY-15 : tête de l'arbre, telle que le serveur la sert ; `timestamp` remis en millisecondes (ADR 0059). */
export interface ServedTreeHead {
  readonly treeSize: number
  readonly rootHash: string
  readonly timestamp: number
  readonly signature: string
}

/** KEY-15 : tête vérifiée, ce que le client garde et compare (PROTOCOL.md, section 13). */
export interface TreeHead {
  readonly treeSize: number
  readonly rootHash: Uint8Array
}

/** Octets signés : `struct("SEAL-sth-v1", u64(treeSize), bytes(rootHash), u64(timestamp))`. */
export function encodeTreeHead(head: {
  readonly treeSize: number
  readonly rootHash: Uint8Array
  readonly timestamp: number
}): Uint8Array<ArrayBuffer> {
  return struct('SEAL-sth-v1', u64(head.treeSize), bytes(head.rootHash), u64(head.timestamp))
}

/**
 * KEY-15, ADR 0059 (décision 2) : la tête, si l'Autorité épinglée l'a signée ; sinon `undefined`. Une entrée d'un
 * attaquant donne `undefined`, jamais une exception.
 */
export async function verifySignedTreeHead(
  served: ServedTreeHead,
  authority: Uint8Array,
): Promise<TreeHead | undefined> {
  try {
    const rootHash = fromBase64Url(served.rootHash)
    if (!Number.isSafeInteger(served.treeSize) || served.treeSize < 0 || rootHash.length !== 32) {
      return undefined
    }
    const encoded = encodeTreeHead({
      treeSize: served.treeSize,
      rootHash,
      timestamp: served.timestamp,
    })
    return (await verifyEd25519(authority, encoded, fromBase64Url(served.signature)))
      ? { treeSize: served.treeSize, rootHash }
      : undefined
  } catch {
    return undefined
  }
}

async function sha256(...parts: readonly Uint8Array[]): Promise<Uint8Array<ArrayBuffer>> {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const data = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    data.set(part, offset)
    offset += part.length
  }
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data))
}

const LEAF = new Uint8Array([0x00])
const NODE = new Uint8Array([0x01])

/** KEY-15 : feuille d'un certificat, SHA-256(0x00 ‖ cert_bytes). */
export function leafHash(certBytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return sha256(LEAF, certBytes)
}

function node(left: Uint8Array, right: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return sha256(NODE, left, right)
}

function equal(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

const odd = (value: number) => value % 2 === 1

/** Exact pour tout entier sûr, là où `Math.log2` arrondit au-delà de 2^48. */
function isPowerOfTwo(value: number): boolean {
  let rest = value
  while (rest > 1 && !odd(rest)) {
    rest /= 2
  }
  return rest === 1
}
const half = (value: number) => Math.floor(value / 2)

/**
 * KEY-15 : la feuille `leaf` est la feuille `index` de l'arbre de `size` feuilles de racine `root` (RFC 9162,
 * 2.1.3.2). Divisions entières plutôt qu'opérations bit à bit, qui tronquent au-delà de 2^31.
 */
export async function verifyInclusion(
  leaf: Uint8Array,
  index: number,
  size: number,
  path: readonly Uint8Array[],
  root: Uint8Array,
): Promise<boolean> {
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(size) || index < 0 || index >= size) {
    return false
  }
  let fn = index
  let sn = size - 1
  let r: Uint8Array = leaf
  for (const p of path) {
    if (sn === 0) {
      return false
    }
    if (odd(fn) || fn === sn) {
      r = await node(p, r)
      while (!odd(fn) && fn !== 0) {
        fn = half(fn)
        sn = half(sn)
      }
    } else {
      r = await node(r, p)
    }
    fn = half(fn)
    sn = half(sn)
  }
  return sn === 0 && equal(r, root)
}

/** KEY-15 : l'arbre de `second` feuilles prolonge celui de `first` (RFC 9162, 2.1.4.2), pour `0 < first < second`. */
export async function verifyConsistency(
  first: number,
  second: number,
  firstRoot: Uint8Array,
  secondRoot: Uint8Array,
  proof: readonly Uint8Array[],
): Promise<boolean> {
  if (
    !Number.isSafeInteger(first) ||
    !Number.isSafeInteger(second) ||
    first <= 0 ||
    first >= second ||
    proof.length === 0
  ) {
    return false
  }
  // Une première taille puissance de 2 est un sous-arbre entier : sa racine ouvre le chemin.
  const path = isPowerOfTwo(first) ? [firstRoot, ...proof] : [...proof]
  let fn = first - 1
  let sn = second - 1
  while (odd(fn)) {
    fn = half(fn)
    sn = half(sn)
  }
  const [start, ...rest] = path
  if (start === undefined) {
    return false
  }
  let fr: Uint8Array = start
  let sr: Uint8Array = start
  for (const c of rest) {
    if (sn === 0) {
      return false
    }
    if (odd(fn) || fn === sn) {
      fr = await node(c, fr)
      sr = await node(c, sr)
      while (!odd(fn) && fn !== 0) {
        fn = half(fn)
        sn = half(sn)
      }
    } else {
      sr = await node(sr, c)
    }
    fn = half(fn)
    sn = half(sn)
  }
  return equal(fr, firstRoot) && equal(sr, secondRoot) && sn === 0
}

/** KEY-15 : preuve d'inclusion telle que le serveur la sert, octets en base64url (PROTOCOL.md, section 13). */
export interface ServedInclusion {
  readonly leafIndex: number
  readonly treeSize: number
  readonly path: readonly string[]
}

/**
 * KEY-15 : lecture du journal, fournie par l'entité authority. `inclusion` rend `undefined` quand le serveur répond
 * que le certificat n'est pas dans l'arbre (404) ; toute autre panne rejette sa promesse.
 */
export interface TransparencySource {
  head(): Promise<ServedTreeHead>
  inclusion(serial: string, treeSize: number): Promise<ServedInclusion | undefined>
  consistency(from: number, to: number): Promise<readonly string[]>
}

/** KEY-15, ADR 0059 (décision 7) : `unlogged` bloque SEAL ; une panne du réseau rejette, sans verdict. */
export type TransparencyCheck = 'logged' | 'unlogged'

function decoded(values: readonly string[]): Uint8Array[] | undefined {
  try {
    return values.map(fromBase64Url)
  } catch {
    return undefined
  }
}

/**
 * KEY-15, ADR 0059 (décisions 2 et 11) : la tête servie est signée par l'Autorité épinglée, prolonge la dernière tête
 * retenue pour ce compte (plus grande avec une preuve de cohérence, ou identique), et contient le certificat enregistré
 * sur l'appareil, celui de l'IK qui signe. La tête n'est retenue qu'après ces trois contrôles, par une
 * comparaison-échange : une autre histoire retenue entre-temps par un autre onglet bloque ; une tête avancée par un
 * autre onglet fait recommencer le contrôle une fois.
 */
export async function checkTransparency(
  store: KeyStore,
  ownerId: string,
  source: TransparencySource,
): Promise<TransparencyCheck> {
  const authority = await store.loadAuthority()
  const certificate = await store.loadCertificate(ownerId)
  if (authority === undefined || certificate === undefined) {
    throw new TypeError('KEY-15 : Autorité épinglée et certificat enregistré attendus')
  }
  const leaf = await leafHash(encodeCertificate(certificate))
  const serial = toBase64Url(certificate.serial)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // La tête gardée se lit avant la tête servie : c'est elle que la comparaison-échange attend.
    const kept = await loadTransparencyHead(store, ownerId)
    const head = await verifySignedTreeHead(await source.head(), authority)
    if (head === undefined || head.treeSize === 0) {
      return 'unlogged'
    }
    if (kept !== undefined && !(await prolongs(kept, head, source))) {
      return 'unlogged'
    }
    if (!(await includes(source, serial, leaf, head))) {
      return 'unlogged'
    }
    const swap = await swapTransparencyHead(store, kept, {
      ownerId,
      treeSize: head.treeSize,
      rootHash: Uint8Array.from(head.rootHash),
    })
    if (swap !== 'moved') {
      return swap === 'advanced' ? 'logged' : 'unlogged'
    }
  }
  throw new Error(
    'KEY-15 : la tête gardée change sans cesse ; contrôle repris à la prochaine lecture',
  )
}

/**
 * KEY-34, ADR 0061 (décision 16) : le certificat `certificate`, déjà vérifié, figure au journal sous une tête signée par
 * l'Autorité épinglée qui prolonge la dernière tête retenue pour `ownerId`. Lecture seule : la tête n'est pas retenue.
 * Faux au moindre doute ; une panne du réseau rejette.
 */
export async function certificateLogged(
  store: KeyStore,
  ownerId: string,
  certificate: StoredCertificate,
  source: TransparencySource,
): Promise<boolean> {
  const authority = await store.loadAuthority()
  if (authority === undefined) {
    return false
  }
  const kept = await loadTransparencyHead(store, ownerId)
  const head = await verifySignedTreeHead(await source.head(), authority)
  if (head === undefined || head.treeSize === 0) {
    return false
  }
  if (kept !== undefined && !(await prolongs(kept, head, source))) {
    return false
  }
  const leaf = await leafHash(encodeCertificate(certificate))
  return includes(source, toBase64Url(certificate.serial), leaf, head)
}

/** Vrai si le serveur prouve la feuille `leaf` du certificat `serial` sous la racine de `head`. */
async function includes(
  source: TransparencySource,
  serial: string,
  leaf: Uint8Array,
  head: TreeHead,
): Promise<boolean> {
  const served = await source.inclusion(serial, head.treeSize)
  const path = served === undefined ? undefined : decoded(served.path)
  return (
    served !== undefined &&
    path !== undefined &&
    served.treeSize === head.treeSize &&
    (await verifyInclusion(leaf, served.leafIndex, head.treeSize, path, head.rootHash))
  )
}

/** Vrai si `head` prolonge `kept` : identique, ou plus grande avec une preuve de cohérence valide. */
async function prolongs(
  kept: TreeHead,
  head: TreeHead,
  source: TransparencySource,
): Promise<boolean> {
  if (head.treeSize === kept.treeSize) {
    return equal(head.rootHash, kept.rootHash)
  }
  if (head.treeSize < kept.treeSize) {
    return false
  }
  const proof = decoded(await source.consistency(kept.treeSize, head.treeSize))
  return (
    proof !== undefined &&
    (await verifyConsistency(kept.treeSize, head.treeSize, kept.rootHash, head.rootHash, proof))
  )
}
