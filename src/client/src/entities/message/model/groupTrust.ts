import type { ContactRegistry } from '@/entities/contact/@x/message'
import { type KeyStore, type ServedGroupOp, verifyGroupOpFrom } from '@/shared/crypto'
import type { RecordedCertificate } from '../api/IMessagesApi'
import { splitRevocation } from './openerSupport'
import { earliestRevocation } from './receptionRules'

/** Ce que le client lit pour croire une opération de groupe ; `verify` se remplace dans les tests. */
export interface GroupTrustDeps {
  /** Le compte local : ses propres opérations se jugent contre l'IK de son trousseau (ADR 0052, décision 2). */
  readonly me: string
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

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

/**
 * GRP-12, ADR 0051 (décision 8), ADR 0052 (décision 2) : une opération est crue si son certificat est signé par
 * l'Autorité, valable et non révoqué à `at` (plus ancienne révocation entre le certificat servi et la CRL, KEY-14), si
 * sa signature porte sur cette opération, puis selon son acteur :
 * - soi : l'IK du trousseau ; une autre IK seulement sous un certificat révoqué depuis et avant l'identité actuelle
 *   (son identité d'avant KEY-34 ou KEY-12) ; sinon, c'est une substitution (comme un message de soi, ADR 0047
 *   décision 7) ;
 * - un autre, sous un certificat valide : sa clé s'observe dans le registre des contacts (KEY-50, KEY-51) ;
 * - un autre, sous un certificat révoqué depuis : sa clé se juge sans rien écrire ({@link ContactRegistry.compareHistoric}) ;
 *   une IK qu'il ne pouvait qu'avoir vue n'est pas crue (ADR 0053, décision 3).
 * Une lecture impossible pour l'instant (certificat ou CRL qui attend une action, AUTH-52 ; trousseau absent) rejette :
 * l'appelant réessaie après la prochaine action.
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
  const actor = op.actorId.toLowerCase()
  if (actor === deps.me.toLowerCase()) {
    const keyring = await deps.store.loadKeyring(deps.me)
    if (keyring === undefined) {
      throw new Error('GRP-12 : trousseau absent, opération de soi en attente')
    }
    // ADR 0052 (décision 2) : une ancienne identité de soi n'a signé qu'avant l'identité actuelle (`createdAt`, tiré
    // sur l'appareil) ; la chaîne ne laisse pas `at` reculer, le serveur ne la date donc pas librement.
    const former = revokedAt !== null && op.at < keyring.createdAt
    return sameBytes(signer.ikPublic, keyring.identityPublicKey) || former ? 'trusted' : 'untrusted'
  }
  if (revokedAt === null) {
    return (await deps.contacts.observe(actor, signer)) === 'changed' ? 'key_changed' : 'trusted'
  }
  // ADR 0053 (décision 3) : une IK historique qu'aucun parcours ne peut faire accepter n'est pas crue.
  return (await deps.contacts.compareHistoric(actor, signer, op.at)) === 'changed'
    ? 'untrusted'
    : 'trusted'
}
