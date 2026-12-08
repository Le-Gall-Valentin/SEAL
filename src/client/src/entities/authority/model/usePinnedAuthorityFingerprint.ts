import { useQuery } from '@tanstack/react-query'
import { authorityFingerprint } from '@/shared/crypto'
import { useKeyStore } from '@/entities/keyring/@x/authority'

/**
 * KEY-10, ADR 0054 (décision 4) : l'empreinte de l'Autorité épinglée sur l'appareil (KEY-11), celle qu'il a vérifiée,
 * et non celle que le serveur annonce ; `undefined` tant qu'elle est lue, ou sans Autorité épinglée.
 */
export function usePinnedAuthorityFingerprint(): string | undefined {
  const store = useKeyStore()
  const query = useQuery({
    queryKey: ['pinned-authority-fingerprint'],
    queryFn: async () => {
      const pinned = await store.loadAuthority()
      return pinned === undefined ? null : authorityFingerprint(pinned)
    },
    retry: false,
  })
  return query.data ?? undefined
}
