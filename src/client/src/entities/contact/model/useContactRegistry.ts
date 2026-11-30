import { useMemo } from 'react'
import { useKeyStore } from '@/entities/keyring/@x/contact'
import { useClock } from '@/shared/lib'
import { type ContactRegistry, createContactRegistry } from './contactRegistry'

/** KEY-50 : le registre des contacts du trousseau injecté, à l'horloge injectée. */
export function useContactRegistry(): ContactRegistry {
  const store = useKeyStore()
  const clock = useClock()
  return useMemo(() => createContactRegistry(store, () => clock.now()), [store, clock])
}
