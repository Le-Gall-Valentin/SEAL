import {
  compareOwnKeys,
  keepsKeyring,
  type Keyring,
  openVault,
  type RecoveryKey,
  reopenVault,
  VaultOpenError,
  vaultFromWire,
} from '@/shared/crypto'
import type { KeysContext } from './completeKeys'

/** KEY-33 : la clé saisie n'ouvre pas le coffre du compte. */
export class WrongRecoveryKeyError extends Error {
  override readonly name = 'WrongRecoveryKeyError'

  constructor() {
    super('clé de récupération refusée')
  }
}

/** KEY-33 : coffre absent, altéré, rejoué ou d'une autre identité que le certificat (ADR 0029, point 5). */
export class InvalidVaultError extends Error {
  override readonly name = 'InvalidVaultError'

  constructor(options?: ErrorOptions) {
    super('coffre invalide', options)
  }
}

/**
 * KEY-33 : nouvel appareil. Le coffre du serveur s'ouvre par la clé de récupération, ici, sans qu'elle soit envoyée ;
 * son IK doit être celle du certificat publié, et il doit contenir toutes les sous-clés publiées (PROTOCOL.md 5.3 :
 * un ancien coffre rejoué est refusé). Le trousseau s'enregistre alors, clés non extractables ; la garde de la zone du
 * compte complète ensuite la publication (completeKeys). Un trousseau déjà présent dont la VDK ouvre le coffre servi,
 * restauré par un autre onglet, est gardé ; celui dont la VDK ne l'ouvre plus (clé de récupération régénérée ailleurs,
 * KEY-35, ADR 0054 décision 11) n'est remplacé que par un trousseau de même IK qui garde toutes ses sous-clés (décision
 * 16 : un ancien coffre rejoué les détruirait). L'appelant tient le verrou des clés.
 */
export async function restoreKeys(context: KeysContext, recoveryKey: RecoveryKey): Promise<void> {
  const { api, store, owner } = context
  const present = await store.loadKeyring(owner.userId)
  const wire = await api.readVault()
  if (wire === undefined) {
    throw new InvalidVaultError()
  }
  if (present !== undefined && (await reopens(present, wire))) {
    return
  }
  const keyring = await opened(owner.userId, wire, recoveryKey)
  const served = await api.readOwnKeys(owner.userId)
  if (served !== undefined && compareOwnKeys(keyring, served).kind !== 'match') {
    throw new InvalidVaultError()
  }
  if (present !== undefined && !keepsKeyring(present, keyring)) {
    throw new InvalidVaultError()
  }
  await store.saveKeyring(keyring)
}

/** La VDK du trousseau présent ouvre-t-elle encore le coffre servi, sans perdre de sous-clé ? */
async function reopens(
  keyring: Keyring,
  wire: Parameters<typeof vaultFromWire>[0],
): Promise<boolean> {
  try {
    await reopenVault(keyring, vaultFromWire(wire))
    return true
  } catch (error) {
    if (error instanceof VaultOpenError) {
      return false
    }
    throw error
  }
}

async function opened(
  userId: string,
  wire: Parameters<typeof vaultFromWire>[0],
  recoveryKey: RecoveryKey,
): Promise<Keyring> {
  try {
    return await openVault(userId, vaultFromWire(wire), recoveryKey)
  } catch (error) {
    if (error instanceof VaultOpenError) {
      throw error.reason === 'key'
        ? new WrongRecoveryKeyError()
        : new InvalidVaultError({ cause: error })
    }
    throw error
  }
}
