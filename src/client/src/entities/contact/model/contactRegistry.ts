import type { ContactEntry, KeyStore, ObservedKey } from '@/shared/crypto'
import { accept, observe, sendBlocked, type Verdict } from './registry'

/** KEY-50, KEY-51 : le registre des contacts de l'appareil, sur le trousseau (ADR 0043, point 11). */
export interface ContactRegistry {
  load(userId: string): Promise<ContactEntry | undefined>
  /** Enregistre la clé vue pour ce contact, en une transaction, et rend le verdict de KEY-50 et KEY-51. */
  observe(userId: string, seen: ObservedKey): Promise<Verdict>
  /** KEY-51 : adopte la clé en attente ; un contact inconnu reste inconnu. */
  accept(userId: string): Promise<void>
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
    async accept(userId) {
      if ((await store.loadContact(userId)) === undefined) {
        return
      }
      await store.updateContact(userId, (current) => {
        if (current === undefined) {
          throw new TypeError('KEY-51 : contact inconnu')
        }
        return accept(current)
      })
    },
    async sendBlocked(userId) {
      return sendBlocked(await store.loadContact(userId))
    },
  }
}
