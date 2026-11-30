import type { ContactEntry, KeyStore, ObservedKey } from '@/shared/crypto'
import { accept, observe, sendBlocked, type Verdict } from './registry'

/** KEY-50, KEY-51 : le registre des contacts de l'appareil, sur le trousseau (ADR 0043, point 11). */
export interface ContactRegistry {
  load(userId: string): Promise<ContactEntry | undefined>
  /** Enregistre la clé vue pour ce contact, en une transaction, et rend le verdict de KEY-50 et KEY-51. */
  observe(userId: string, seen: ObservedKey): Promise<Verdict>
  /**
   * KEY-51 : le verdict de `seen`, sans rien écrire (message transféré, certificat révoqué depuis ; ADR 0047). Une IK
   * acceptée auparavant n'est connue que si `formerAllowed` (certificat révoqué depuis la réception).
   */
  compare(userId: string, seen: ObservedKey, formerAllowed?: boolean): Promise<Verdict>
  /**
   * KEY-51 : adopte la clé en attente si c'est celle que l'utilisateur a vue (`shown`) ; vrai si elle est adoptée.
   * Un contact inconnu reste inconnu.
   */
  accept(userId: string, shown: Uint8Array): Promise<boolean>
  sendBlocked(userId: string): Promise<boolean>
}

export function createContactRegistry(store: KeyStore, now: () => number): ContactRegistry {
  return {
    load: (userId) => store.loadContact(userId),
    async observe(userId, seen) {
      let verdict: Verdict = 'known'
      await store.updateContact(userId, (current) => {
        const result = observe(userId, current, seen, now())
        verdict = result.verdict
        return result.entry
      })
      return verdict
    },
    async compare(userId, seen, formerAllowed = false) {
      const entry = await store.loadContact(userId)
      // ADR 0047 décision 8 : un premier contact sous un certificat révoqué depuis (date du serveur) n'est pas un
      // premier usage de confiance.
      if (entry === undefined && formerAllowed) {
        return 'changed'
      }
      return observe(userId, entry, seen, now(), formerAllowed).verdict
    },
    async accept(userId, shown) {
      if ((await store.loadContact(userId)) === undefined) {
        return false
      }
      let adopted = false
      await store.updateContact(userId, (current) => {
        if (current === undefined) {
          throw new TypeError('KEY-51 : contact inconnu')
        }
        const next = accept(current, shown)
        adopted = next !== current
        return next
      })
      return adopted
    },
    async sendBlocked(userId) {
      return sendBlocked(await store.loadContact(userId))
    },
  }
}
