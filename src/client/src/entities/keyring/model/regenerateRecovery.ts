import {
  type Keyring,
  openVault,
  type RecoveryKey,
  rewrapVault,
  vaultFromWire,
  VaultOpenError,
  vaultToWire,
} from '@/shared/crypto'
import { ApiError } from '@/shared/lib'
import type { StoredVaultView } from '../api/IKeysApi'
import { type KeysContext, StaleVaultError, vaultRefusal } from './completeKeys'
import { InvalidVaultError } from './restoreKeys'
import { VaultTakenError } from './saveVault'

/** KEY-32 : relectures après un 409 avant d'abandonner, comme la rotation (ADR 0029, point 11). */
const ATTEMPTS = 3

/**
 * KEY-35, ADR 0054 (décision 2), PROTOCOL.md 5.7 : protège le coffre par `recoveryKey`, tirée par l'appelant et déjà
 * montrée à l'utilisateur, sous une nouvelle VDK, en version suivante ; l'appareil n'enregistre le trousseau à la
 * nouvelle VDK qu'une fois le coffre écrit. Un coffre servi que `recoveryKey` ouvre déjà vient d'un envoi dont la
 * réponse s'est perdue : il est adopté, sans réécriture. Un 409 relit et refait. 403 REAUTH_REQUIRED et tout refus 4xx
 * remontent sans effet : l'appelant relance avec la même clé après la ré-authentification. L'appelant tient le verrou
 * des clés.
 */
export async function regenerateRecovery(
  context: KeysContext,
  recoveryKey: RecoveryKey,
): Promise<void> {
  const { api, store, owner } = context
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const keyring = await store.loadKeyring(owner.userId)
    if (keyring === undefined) {
      throw new StaleVaultError()
    }
    const wire = await api.readVault()
    if (wire === undefined) {
      throw new InvalidVaultError()
    }
    if (await adopted(context, wire, recoveryKey)) {
      return
    }
    const next = await rewrapped(keyring, wire, recoveryKey)
    let result: 'saved' | 'conflict'
    try {
      result = await api.regenerateRecoveryKey(vaultToWire(next.vault))
    } catch (error) {
      // Seul un refus 4xx prouve que rien n'a été écrit : sinon, le coffre relu le dit.
      const refused = error instanceof ApiError && error.status >= 400 && error.status < 500
      if (!refused) {
        const reread = await api.readVault()
        if (reread !== undefined && (await adopted(context, reread, recoveryKey))) {
          return
        }
      }
      throw error
    }
    if (result === 'saved') {
      await store.saveKeyring(next.keyring)
      return
    }
  }
  throw new VaultTakenError()
}

/** Vrai, et le trousseau ouvert enregistré, si `recoveryKey` ouvre déjà le coffre servi. */
async function adopted(
  { store, owner }: KeysContext,
  wire: StoredVaultView,
  recoveryKey: RecoveryKey,
): Promise<boolean> {
  let opened: Keyring
  try {
    opened = await openVault(owner.userId, vaultFromWire(wire), recoveryKey)
  } catch (error) {
    if (error instanceof VaultOpenError) {
      return false
    }
    throw error
  }
  await store.saveKeyring(opened)
  return true
}

/**
 * PROTOCOL.md 5.5, échec fermé : un coffre que la VDK de l'appareil ne relit pas n'est pas rechiffré ; VDK périmée ou
 * coffre rejoué (ADR 0054, décision 16).
 */
async function rewrapped(keyring: Keyring, wire: StoredVaultView, recoveryKey: RecoveryKey) {
  try {
    return await rewrapVault(keyring, vaultFromWire(wire), recoveryKey)
  } catch (error) {
    throw vaultRefusal(error)
  }
}
