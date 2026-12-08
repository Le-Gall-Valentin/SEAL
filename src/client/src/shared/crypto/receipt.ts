import { fromBase64Url, toBase64Url } from './base64url'
import { equalBytes } from './bytes'
import { type ServedCertificate, verifyCertificate } from './certificate'
import { bytes, struct, u64, u8, uuid } from './canonical'
import { verifyEd25519 } from './ed25519'
import { type Keyring, signWithIdentity } from './keyring'
import type { KeyStore, ObservedKey } from './keystore'

/** NR-04 : 1 DELIVERED (déchiffré et vérifié), 2 READ (affiché). */
export type ReceiptKind = 1 | 2

/** NR-04 : champs de l'accusé signé par l'IK du destinataire (CDC 9, PROTOCOL.md section 10, ADR 0049). */
export interface ReceiptFields {
  readonly kind: ReceiptKind
  readonly messageId: string
  readonly conversationId: string
  readonly recipientId: string
  readonly recipientCertSerial: Uint8Array
  /** SHA-256 du `SignedPayload` déchiffré. */
  readonly payloadHash: Uint8Array
  readonly at: number
}

/**
 * Octets signés : `struct("SEAL-receipt-v1", u8(kind), uuid(messageId), uuid(conversationId), uuid(recipientId),
 * bytes(recipientCertSerial), bytes(payloadHash), u64(at))`.
 */
export function encodeReceipt(fields: ReceiptFields): Uint8Array<ArrayBuffer> {
  return struct(
    'SEAL-receipt-v1',
    u8(fields.kind),
    uuid(fields.messageId),
    uuid(fields.conversationId),
    uuid(fields.recipientId),
    bytes(fields.recipientCertSerial),
    bytes(fields.payloadHash),
    u64(fields.at),
  )
}

/** NR-04 : accusé tel qu'il circule (`receipt.send`, `receipt.new`), date en millisecondes, octets en base64url. */
export interface ServedReceipt {
  readonly kind: ReceiptKind
  readonly messageId: string
  readonly conversationId: string
  readonly recipientId: string
  readonly recipientCertSerial: string
  readonly payloadHash: string
  readonly at: number
  readonly signature: string
}

/** Ce que le lecteur accuse : le message, son propre certificat et l'empreinte du `SignedPayload` vérifié. */
export interface ReceiptRequest {
  readonly kind: ReceiptKind
  readonly messageId: string
  readonly conversationId: string
  readonly recipientCertSerial: string
  readonly payloadHash: Uint8Array
  readonly at: number
}

/** NR-04 : accusé signé par l'IK du trousseau, pour son titulaire (ADR 0049, décision 9). */
export async function signReceipt(
  keyring: Keyring,
  request: ReceiptRequest,
): Promise<ServedReceipt> {
  const fields: ReceiptFields = {
    ...request,
    recipientId: keyring.userId.toLowerCase(),
    recipientCertSerial: fromBase64Url(request.recipientCertSerial),
  }
  const signature = await signWithIdentity(keyring, encodeReceipt(fields))
  return {
    ...request,
    recipientId: fields.recipientId,
    payloadHash: toBase64Url(request.payloadHash),
    signature: toBase64Url(signature),
  }
}

/**
 * NR-04, ADR 0049 (décision 13) : vrai si l'IK du destinataire a signé cet accusé, pour le `SignedPayload` dont
 * l'émetteur connaît l'empreinte. Une entrée d'un attaquant donne faux, jamais une exception.
 */
export async function verifyReceipt(
  receipt: ServedReceipt,
  recipientIk: Uint8Array,
  expectedPayloadHash: Uint8Array,
): Promise<boolean> {
  try {
    const payloadHash = fromBase64Url(receipt.payloadHash)
    if (!equalBytes(payloadHash, expectedPayloadHash)) {
      return false
    }
    const encoded = encodeReceipt({
      ...receipt,
      recipientCertSerial: fromBase64Url(receipt.recipientCertSerial),
      payloadHash,
    })
    return await verifyEd25519(recipientIk, encoded, fromBase64Url(receipt.signature))
  } catch {
    return false
  }
}

/** Certificat du destinataire d'un accusé, tel que servi par `keys/certificates/{serial}`, et sa révocation. */
export interface RecipientCertificate {
  readonly certificate: ServedCertificate
  readonly revokedAt: number | null
}

/**
 * NR-04, ADR 0049 (décisions 13 et 22) : la clé qui a signé l'accusé, si le certificat qui le vérifie est celui du
 * destinataire, signé par l'Autorité épinglée, valable et non révoqué à la date de l'accusé, et si sa signature porte
 * sur le `SignedPayload` envoyé ; sinon `null`. L'appelant compare cette clé au registre des contacts : l'Autorité seule
 * ne suffit pas, un serveur compromis pouvant émettre un certificat neuf.
 */
export async function verifyReceiptFrom(
  store: KeyStore,
  receipt: ServedReceipt,
  recipient: RecipientCertificate,
  expectedPayloadHash: Uint8Array,
): Promise<ObservedKey | null> {
  if (
    recipient.certificate.serial !== receipt.recipientCertSerial ||
    (recipient.revokedAt !== null && recipient.revokedAt <= receipt.at)
  ) {
    return null
  }
  try {
    const verified = await verifyCertificate(
      store,
      recipient.certificate,
      receipt.recipientId,
      receipt.at,
      0,
    )
    return (await verifyReceipt(receipt, verified.ikPublic, expectedPayloadHash))
      ? { certSerial: verified.serial, ikPublic: verified.ikPublic, notBefore: verified.notBefore }
      : null
  } catch {
    return null
  }
}
