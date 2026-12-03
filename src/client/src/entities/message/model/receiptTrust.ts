import type { ContactRegistry } from '@/entities/contact/@x/message'
import { type KeyStore, type ServedCertificate, verifyReceiptFrom } from '@/shared/crypto'
import type { RecordedCertificate, ReceiptView } from '../api/IMessagesApi'
import { splitRevocation } from './openerSupport'
import { earliestRevocation } from './receptionRules'

/** Ce que l'émetteur lit pour croire un accusé ; `verify` se remplace dans les tests. */
export interface ReceiptTrustDeps {
  readonly store: KeyStore
  readonly contacts: ContactRegistry
  /** Certificat du destinataire, servi avec sa révocation ; `undefined` s'il est inconnu. */
  readonly certificate: (serial: string) => Promise<RecordedCertificate | undefined>
  /** KEY-13 : date de révocation de la CRL vérifiée, ou `null` ; rejette tant qu'une CRL périmée attend une action. */
  readonly revocation: (serial: string) => Promise<number | null>
  readonly verify?: typeof verifyReceiptFrom
}

/** Un de ses messages vérifiés, que ses accusés doivent couvrir. */
export interface ReceiptSubject {
  readonly messageId: string
  readonly senderId: string
  readonly serverReceivedAt: number
  readonly payloadHash: Uint8Array
  readonly recipientIds: readonly string[]
}

/**
 * NR-04, ADR 0049 (décision 19) : un accusé tient à son message s'il en porte l'identifiant, vient d'un destinataire
 * signé autre que l'émetteur, et n'est pas daté avant l'arrivée du message (`serverReceivedAt` signé).
 */
export function receiptFitsMessage(receipt: ReceiptView, subject: ReceiptSubject): boolean {
  return (
    receipt.messageId === subject.messageId &&
    receipt.recipientId !== subject.senderId &&
    subject.recipientIds.includes(receipt.recipientId) &&
    receipt.at >= subject.serverReceivedAt
  )
}

/**
 * NR-04, NR-05, ADR 0049 (décisions 13, 19 et 22) : le certificat signé du destinataire si l'accusé est cru, sinon
 * `null`. Il est cru s'il tient au message, si son certificat est signé par l'Autorité, valable et non révoqué à sa
 * date (plus ancienne révocation entre le certificat servi et la CRL), si sa signature porte sur ce `SignedPayload`, et
 * si la clé qui l'a signé est celle du registre des contacts (premier contact accepté, clé changée non) : un serveur
 * qui émet un certificat neuf pour le destinataire ne fabrique donc pas de « Lu ». Une lecture impossible pour l'instant
 * (certificat ou CRL qui attend une action, AUTH-52) rejette : l'appelant réessaie après la prochaine action.
 */
export async function trustedReceipt(
  deps: ReceiptTrustDeps,
  receipt: ReceiptView,
  subject: ReceiptSubject,
): Promise<ServedCertificate | null> {
  if (!receiptFitsMessage(receipt, subject)) {
    return null
  }
  const recorded = await deps.certificate(receipt.recipientCertSerial)
  if (recorded === undefined) {
    return null
  }
  const { certificate, revokedAt: served } = splitRevocation(recorded)
  const revokedAt = earliestRevocation(served, await deps.revocation(receipt.recipientCertSerial))
  const signer = await (deps.verify ?? verifyReceiptFrom)(
    deps.store,
    receipt,
    { certificate, revokedAt },
    subject.payloadHash,
  )
  if (signer === null) {
    return null
  }
  const verdict = await deps.contacts.compare(receipt.recipientId, signer, revokedAt !== null)
  return verdict === 'changed' ? null : certificate
}
