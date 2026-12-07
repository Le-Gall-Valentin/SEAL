import { useQuery } from '@tanstack/react-query'
import { useKeyStore } from './keyStorePort'

/** KEY-52 : la clé d'identité de ce compte, telle que certifiée (« Votre clé », « Clé d'identité · créée le … »). */
export interface OwnIdentity {
  readonly ikPublic: Uint8Array
  readonly username: string
  /** `notBefore` du certificat enregistré, en millisecondes Unix. */
  readonly createdAt: number
}

/**
 * KEY-52, ADR 0054 (décisions 5 et 6) : la clé d'identité du certificat enregistré sur l'appareil, vérifié à son
 * enregistrement (KEY-06) ; `undefined` tant qu'il est lu, ou s'il n'y en a pas.
 */
export function useOwnIdentity(userId: string): OwnIdentity | undefined {
  const store = useKeyStore()
  const query = useQuery({
    queryKey: ['own-identity', userId],
    queryFn: async () => {
      const certificate = await store.loadCertificate(userId)
      return certificate === undefined
        ? null
        : {
            ikPublic: certificate.ikPublic,
            username: certificate.username,
            createdAt: certificate.notBefore,
          }
    },
    retry: false,
  })
  return query.data ?? undefined
}
