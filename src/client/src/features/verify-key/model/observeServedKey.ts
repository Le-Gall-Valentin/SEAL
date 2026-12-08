import type { ContactRegistry } from '@/entities/contact'
import {
  chooseSubkey,
  type KeyStore,
  type ServedUserKeys,
  SubkeyUnavailableError,
} from '@/shared/crypto'

export interface KeyChangeDeps {
  readonly store: KeyStore
  readonly contacts: ContactRegistry
  /** API-02 : les clés servies du contact, relues. */
  readonly userKeys: (userId: string) => Promise<ServedUserKeys | undefined>
  readonly now: () => number
  readonly choose?: typeof chooseSubkey
}

/**
 * KEY-51, KEY-34 : après `key.changed`, et à l'ouverture d'une directe (ADR 0054, décisions 13 et 20), relit les clés du
 * contact, les vérifie (certificat de l'Autorité et liaison de la sous-clé, KEY-20) et inscrit l'IK au registre :
 * l'alerte de clé modifiée précède le prochain envoi, et la pastille de la directe montre la clé avant le premier
 * message. Sans clé vérifiable, rien ne change ; le prochain message du contact sera jugé.
 */
export async function observeKeyChange(deps: KeyChangeDeps, userId: string): Promise<void> {
  const served = await deps.userKeys(userId)
  if (served === undefined) {
    return
  }
  let chosen
  try {
    chosen = await (deps.choose ?? chooseSubkey)(deps.store, served, userId, deps.now())
  } catch (error) {
    if (error instanceof SubkeyUnavailableError) {
      return
    }
    throw error
  }
  await deps.contacts.observe(userId, {
    certSerial: chosen.certSerial,
    ikPublic: chosen.ikPublic,
    notBefore: chosen.notBefore,
  })
}
