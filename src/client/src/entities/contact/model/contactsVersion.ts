import { type QueryClient, useQuery } from '@tanstack/react-query'

/** KEY-51 : compteur des changements du registre d'un compte (nouvelle clé en attente, clé acceptée). */
export const contactsVersionKey = (ownerId: string) => ['contacts', ownerId, 'version'] as const

/** KEY-51, ADR 0048 décision 11 : signale un changement du registre, pour que les écrans rejugent leurs clés. */
export function bumpContactsVersion(client: QueryClient, ownerId: string): void {
  client.setQueryData<number>(contactsVersionKey(ownerId), (version = 0) => version + 1)
}

/** La version du registre du compte ; change à chaque nouvelle clé en attente ou acceptation, sans requête. */
export function useContactsVersion(ownerId: string): number {
  return useQuery({
    queryKey: contactsVersionKey(ownerId),
    queryFn: () => 0,
    initialData: 0,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  }).data
}
