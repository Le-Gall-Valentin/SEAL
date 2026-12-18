import { compareOwnKeys } from '@/shared/crypto'
import type { OwnKeysView } from '../api/IKeysApi'
import {
  ForeignIdentityError,
  type KeysContext,
  publishSubkey,
  refreshed,
  StaleVaultError,
} from './completeKeys'
import { VaultTakenError } from './saveVault'

/** KEY-21 : rotation après 30 jours, sur 45 de validité, soit 15 jours de chevauchement. */
const ROTATION_AGE_MS = 30 * 86_400_000

/** KEY-32, ADR 0029 (point 11) : relectures après un 409 du coffre avant d'abandonner. */
const ATTEMPTS = 3

/**
 * KEY-21, ADR 0054 (décision 10) : publie une nouvelle sous-clé si la plus récente des sous-clés publiées et valides a
 * 30 jours ou plus, s'il n'y en a aucune, ou si aucune n'est X-Wing (MSG-50, ADR 0060, décision 3). L'échéance se juge sur les sous-clés servies, et non sur celles de
 * l'appareil : une sous-clé écrite au coffre mais dont la publication a échoué serait sinon tenue pour fraîche. La
 * sous-clé est écrite au coffre avant d'être publiée (ADR 0025, point 15) ; les anciennes restent au trousseau. Une
 * sous-clé publiée par un autre appareil est d'abord reprise du coffre. Un 409 du coffre relit et refait. L'appelant
 * tient le verrou des clés.
 */
export async function rotateIfDue(context: KeysContext, now: number): Promise<'rotated' | 'fresh'> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      return await rotateOnce(context, now)
    } catch (error) {
      if (!(error instanceof VaultTakenError)) {
        throw error
      }
    }
  }
  throw new VaultTakenError()
}

async function rotateOnce(context: KeysContext, now: number): Promise<'rotated' | 'fresh'> {
  const { api, store, owner } = context
  let keyring = await store.loadKeyring(owner.userId)
  if (keyring === undefined) {
    throw new StaleVaultError()
  }
  const served = await api.readOwnKeys(owner.userId)
  if (served === undefined) {
    throw new ForeignIdentityError()
  }
  const comparison = compareOwnKeys(keyring, served)
  if (comparison.kind === 'foreign') {
    throw new ForeignIdentityError()
  }
  if (comparison.kind === 'stale') {
    keyring = await refreshed(context, keyring, served)
  }
  if (!isDue(served, now)) {
    return 'fresh'
  }
  await publishSubkey(context, keyring, served, true)
  return 'rotated'
}

/**
 * KEY-21 : aucune sous-clé valide de moins de 30 jours. MSG-50, ADR 0060 (décision 3) : ni sous-clé X-Wing valide, au
 * premier lancement d'un compte qui n'en a pas encore publié.
 */
function isDue(served: OwnKeysView, now: number): boolean {
  const live = served.subkeys.filter((subkey) => subkey.expiresAt > now)
  return (
    !live.some((subkey) => now - subkey.createdAt < ROTATION_AGE_MS) ||
    !live.some((subkey) => subkey.kem === 'X-WING')
  )
}
