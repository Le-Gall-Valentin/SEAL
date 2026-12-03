import type { ContactRegistry } from '@/entities/contact/@x/message'
import { type KeyStore, type ServedGroupOp, verifyGroupOpFrom } from '@/shared/crypto'
import type { RecordedCertificate } from '../api/IMessagesApi'
import { splitRevocation } from './openerSupport'
import { earliestRevocation } from './receptionRules'

/** Ce que le client lit pour croire une opération de groupe ; `verify` se remplace dans les tests. */
export interface GroupTrustDeps {
  readonly store: KeyStore
  readonly contacts: ContactRegistry
  /** Certificat de l'acteur, servi avec sa révocation ; `undefined` s'il est inconnu. */
  readonly certificate: (serial: string) => Promise<RecordedCertificate | undefined>
  /** KEY-13 : date de révocation de la CRL vérifiée, ou `null` ; rejette tant qu'une CRL périmée attend une action. */
  readonly revocation: (serial: string) => Promise<number | null>
  readonly verify?: typeof verifyGroupOpFrom
}

/** `trusted` ; `key_changed` : clé de l'acteur autre que celle du registre (KEY-51) ; `untrusted` : refusée. */
export type GroupOpTrust = 'trusted' | 'key_changed' | 'untrusted'

/**
 * GRP-12, ADR 0051 (décision 8) : une opération est crue si son certificat est signé par l'Autorité, valable et non
 * révoqué à `at` (plus ancienne révocation entre le certificat servi et la CRL, KEY-14), si sa signature porte sur
 * cette opération, et si la clé de l'acteur est celle du registre des contacts (premier contact accepté). Un serveur
 * qui émet un certificat neuf au nom d'un membre ne fabrique donc pas d'ADD fantôme. Une lecture impossible pour
 * l'instant (certificat ou CRL qui attend une action, AUTH-52) rejette : l'appelant réessaie après la prochaine action.
 */
export async function trustedGroupOp(
  deps: GroupTrustDeps,
  op: ServedGroupOp,
): Promise<GroupOpTrust> {
  const recorded = await deps.certificate(op.actorCertSerial)
  if (recorded === undefined) {
    return 'untrusted'
  }
  const { certificate, revokedAt: served } = splitRevocation(recorded)
  const revokedAt = earliestRevocation(served, await deps.revocation(op.actorCertSerial))
  const signer = await (deps.verify ?? verifyGroupOpFrom)(deps.store, op, {
    certificate,
    revokedAt,
  })
  if (signer === null) {
    return 'untrusted'
  }
  const verdict = await deps.contacts.compare(op.actorId.toLowerCase(), signer, revokedAt !== null)
  return verdict === 'changed' ? 'key_changed' : 'trusted'
}
