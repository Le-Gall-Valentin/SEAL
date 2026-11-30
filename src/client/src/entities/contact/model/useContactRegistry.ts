import { useMemo } from 'react'
import { useKeyStore } from '@/entities/keyring/@x/contact'
import { useClock } from '@/shared/lib'
import { type ContactRegistry, createContactRegistry } from './contactRegistry'

/** KEY-50, ADR 0047 décision 9 : le registre du compte `ownerId`, sur le trousseau injecté, à l'horloge injectée. */
export function useContactRegistry(ownerId: string): ContactRegistry {
  const store = useKeyStore()
  const clock = useClock()
  return useMemo(
    () => createContactRegistry(store, ownerId, () => clock.now()),
    [store, ownerId, clock],
  )
}
