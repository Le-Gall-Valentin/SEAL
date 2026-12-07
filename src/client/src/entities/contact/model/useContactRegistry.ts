import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useKeyStore } from '@/entities/keyring/@x/contact'
import { useClock } from '@/shared/lib'
import { type ContactRegistry, createContactRegistry } from './contactRegistry'
import { bumpContactsVersion } from './contactsVersion'

function sameBytes(left: Uint8Array | undefined, right: Uint8Array): boolean {
  return (
    left !== undefined && left.length === right.length && left.every((byte, i) => byte === right[i])
  )
}

/**
 * KEY-50, ADR 0047 décision 9 : le registre du compte `ownerId`, sur le trousseau injecté, à l'horloge injectée. Une
 * première clé, une nouvelle clé observée ou acceptée change la version du registre (KEY-51, ADR 0048 décision 11).
 */
export function useContactRegistry(ownerId: string): ContactRegistry {
  const store = useKeyStore()
  const clock = useClock()
  const client = useQueryClient()
  return useMemo(() => {
    const registry = createContactRegistry(store, ownerId, () => clock.now())
    return {
      ...registry,
      async observe(userId, seen) {
        const before = (await registry.load(userId))?.pending?.ikPublic
        const verdict = await registry.observe(userId, seen)
        // Une clé déjà en attente, revue, ne change rien : seule une nouvelle clé en attente change la version, ou la
        // première clé d'un contact, que la pastille montre dès l'ouverture de la directe (ADR 0054, décision 13).
        if (verdict === 'first' || (verdict === 'changed' && !sameBytes(before, seen.ikPublic))) {
          bumpContactsVersion(client, ownerId)
        }
        return verdict
      },
      async accept(userId, shown) {
        const adopted = await registry.accept(userId, shown)
        if (adopted) {
          bumpContactsVersion(client, ownerId)
        }
        return adopted
      },
      // KEY-52 : une clé vérifiée change l'état affiché (sceau, panneau) et bloque désormais l'envoi sur changement.
      async markVerified(userId, shown) {
        const verified = await registry.markVerified(userId, shown)
        if (verified) {
          bumpContactsVersion(client, ownerId)
        }
        return verified
      },
    }
  }, [store, ownerId, clock, client])
}
