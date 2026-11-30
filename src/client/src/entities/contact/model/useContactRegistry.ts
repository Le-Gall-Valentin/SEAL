import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useKeyStore } from '@/entities/keyring/@x/contact'
import { useClock } from '@/shared/lib'
import { type ContactRegistry, createContactRegistry } from './contactRegistry'
import { bumpContactsVersion } from './contactsVersion'

/**
 * KEY-50, ADR 0047 décision 9 : le registre du compte `ownerId`, sur le trousseau injecté, à l'horloge injectée. Une
 * nouvelle clé observée ou acceptée change la version du registre (KEY-51, ADR 0048 décision 11).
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
        const verdict = await registry.observe(userId, seen)
        if (verdict === 'changed') {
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
    }
  }, [store, ownerId, clock, client])
}
