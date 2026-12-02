/**
 * vectors/non-repudiation.json (PROTOCOL.md, sections 8 à 10 ; ADR 0049), lu par les tests sous Node comme dans
 * Chromium : chacun lit le fichier à sa façon et passe le document.
 */
import { base64url, decimal, number, record, records, string, type Json } from './vectorReader'
import type { CrlFields } from '../crl'
import type { ReceiptFields } from '../receipt'
import type { TimestampTokenFields } from '../timestamp'

export function publicKeyOf(document: Json, role: string): Uint8Array<ArrayBuffer> {
  return base64url(record(record(document.keys)[role]), 'publicKey')
}

export function cases(document: Json, section: string): Json[] {
  const found = records(document[section])
  if (found.length === 0) {
    throw new Error(`vecteurs : aucun cas dans ${section}`)
  }
  return found
}

export function forgeries(document: Json, structure: string): Json[] {
  const found = cases(document, 'forgeries').filter(
    (forgery) => string(forgery, 'structure') === structure,
  )
  if (found.length === 0) {
    throw new Error(`vecteurs : aucune falsification de ${structure}`)
  }
  return found
}

export function timestampFields(json: Json): TimestampTokenFields {
  return {
    messageId: string(json, 'messageId'),
    conversationId: string(json, 'conversationId'),
    senderId: string(json, 'senderId'),
    envelopeHash: base64url(json, 'envelopeHash'),
    serverReceivedAt: decimal(json, 'serverReceivedAt'),
    serverSeq: decimal(json, 'serverSeq'),
  }
}

export function crlFields(json: Json): CrlFields {
  return {
    issuedAt: decimal(json, 'issuedAt'),
    nextUpdate: decimal(json, 'nextUpdate'),
    revoked: records(json.revoked).map((entry) => ({
      serial: base64url(entry, 'serial'),
      revokedAt: decimal(entry, 'revokedAt'),
      reason: number(entry, 'reason'),
    })),
  }
}

export function receiptFields(json: Json): ReceiptFields {
  const kind = number(json, 'kind')
  if (kind !== 1 && kind !== 2) {
    throw new Error('vecteurs : type d’accusé inconnu')
  }
  return {
    kind,
    messageId: string(json, 'messageId'),
    conversationId: string(json, 'conversationId'),
    recipientId: string(json, 'recipientId'),
    recipientCertSerial: base64url(json, 'recipientCertSerial'),
    payloadHash: base64url(json, 'payloadHash'),
    at: decimal(json, 'at'),
  }
}
