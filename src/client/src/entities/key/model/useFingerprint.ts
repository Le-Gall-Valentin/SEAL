import { useQuery } from '@tanstack/react-query'
import { identityFingerprint } from '@/shared/crypto'

/**
 * KEY-52, PROTOCOL.md 4.6 : l'empreinte `SEAL-fpr-v1` de `ikPublic`, en 64 chiffres hexadécimaux majuscules ;
 * `undefined` pendant le calcul, sans clé, ou pour une clé mal formée (échec fermé : aucun motif n'est inventé).
 */
export function useFingerprint(ikPublic: Uint8Array | undefined): string | undefined {
  const query = useQuery({
    queryKey: ['fingerprint', ikPublic === undefined ? '' : [...ikPublic].join(',')],
    queryFn: () => (ikPublic === undefined ? null : identityFingerprint(ikPublic)),
    enabled: ikPublic !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  return query.data ?? undefined
}
