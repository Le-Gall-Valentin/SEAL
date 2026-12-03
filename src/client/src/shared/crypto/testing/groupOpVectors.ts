/**
 * vectors/group-ops.json (PROTOCOL.md, section 12 ; ADR 0051), lu par les tests sous Node comme dans Chromium : chacun
 * lit le fichier à sa façon et passe le document.
 */
import type { GroupOpFields, GroupOpType } from '../groupOp'
import {
  base64url,
  decimal,
  number,
  record,
  records,
  string,
  strings,
  type Json,
} from './vectorReader'

export function groupOpFields(json: Json): GroupOpFields {
  const type = number(json, 'type')
  if (type < 1 || type > 5) {
    throw new Error('vecteurs : type d’opération inconnu')
  }
  return {
    conversationId: string(json, 'conversationId'),
    seq: decimal(json, 'seq'),
    prevHash: base64url(json, 'prevHash'),
    actorId: string(json, 'actorId'),
    actorCertSerial: base64url(json, 'actorCertSerial'),
    type: type as GroupOpType,
    targets: strings(json, 'targets'),
    name: string(json, 'name'),
    at: decimal(json, 'at'),
  }
}

/** Les membres des vecteurs (alice, bob, carol) : identifiant, graine, clé publique et certificat. */
export function groupMembers(document: Json): Json[] {
  return Object.values(record(document.members)).map(record)
}

/** Clé publique de l'acteur d'une opération. */
export function actorKeyOf(document: Json, fields: Json): Uint8Array<ArrayBuffer> {
  const member = groupMembers(document).find(
    (candidate) => string(candidate, 'userId') === string(fields, 'actorId'),
  )
  if (member === undefined) {
    throw new Error('vecteurs : acteur inconnu')
  }
  return base64url(member, 'publicKey')
}

export function groupForgeries(document: Json, rejectedBy: string): Json[] {
  const found = records(document.forgeries).filter(
    (forgery) => string(forgery, 'rejectedBy') === rejectedBy,
  )
  if (found.length === 0) {
    throw new Error(`vecteurs : aucune falsification « ${rejectedBy} »`)
  }
  return found
}
