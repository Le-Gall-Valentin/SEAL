import { toBase64Url } from './base64url'
import type { ServedCertificate } from './certificate'
import type { Keyring } from './keyring'
import type { KeyStore } from './keystore'
import { decodeEnvelope, unwrapCek } from './openMessage'
import type { ServedReceipt } from './receipt'
import { parseServedToken } from './timestamp'

/** NR-06 : un accusé vérifié et le certificat de son destinataire (ADR 0049, décision 15). */
export interface ProofReceipt extends ServedReceipt {
  readonly recipientCertificate: ServedCertificate
}

/** Ce que l'écran sait d'un message vérifié : enveloppe, jeton servi, certificat de l'émetteur et accusés vérifiés. */
export interface ProofSource {
  readonly envelope: unknown
  readonly timestampToken: unknown
  readonly senderCertificate: ServedCertificate
  readonly receipts: readonly ProofReceipt[]
}

function certificateFields(certificate: ServedCertificate) {
  return {
    serial: certificate.serial,
    issuerKeyId: certificate.issuerKeyId,
    subjectId: certificate.subjectId,
    username: certificate.username,
    ikPublic: certificate.ikPublic,
    notBefore: certificate.notBefore,
    notAfter: certificate.notAfter,
    usage: certificate.usage,
    signature: certificate.signature,
  }
}

/**
 * NR-06, ADR 0049 (décisions 14 et 15) : le fichier de preuve `seal-proof-v1` d'un message (PROTOCOL.md 11). La CEK
 * est rouverte ici par la sous-clé du trousseau et ne quitte le module que dans ce texte, que l'utilisateur exporte ;
 * jamais vers le réseau. Sans Autorité épinglée, sans encapsulation pour ce trousseau ou avec un jeton mal formé, lève.
 */
export async function buildProof(
  store: KeyStore,
  keyring: Keyring,
  source: ProofSource,
): Promise<string> {
  const authority = await store.loadAuthority()
  if (authority === undefined) {
    throw new Error('preuve : Autorité non épinglée')
  }
  const token = parseServedToken(source.timestampToken)
  if (token === undefined) {
    throw new Error('preuve : jeton d’horodatage illisible')
  }
  const cek = await unwrapCek(keyring, decodeEnvelope(source.envelope))
  try {
    return `${JSON.stringify(
      {
        format: 'seal-proof-v1',
        envelope: source.envelope,
        cek: toBase64Url(cek),
        senderCertificate: certificateFields(source.senderCertificate),
        caPublicKey: toBase64Url(authority),
        timestampToken: {
          messageId: token.messageId,
          conversationId: token.conversationId,
          senderId: token.senderId,
          envelopeHash: token.envelopeHash,
          serverReceivedAt: token.serverReceivedAt,
          serverSeq: token.serverSeq,
          signature: token.signature,
        },
        receipts: source.receipts.map((receipt) => ({
          kind: receipt.kind,
          messageId: receipt.messageId,
          conversationId: receipt.conversationId,
          recipientId: receipt.recipientId,
          recipientCertSerial: receipt.recipientCertSerial,
          payloadHash: receipt.payloadHash,
          at: receipt.at,
          signature: receipt.signature,
          recipientCertificate: certificateFields(receipt.recipientCertificate),
        })),
      },
      null,
      2,
    )}\n`
  } finally {
    cek.fill(0)
  }
}
