import { useQuery } from '@tanstack/react-query'
import { useCertificateLogged, useRevocationReader } from '@/entities/authority'
import { type KeyOwner, type OwnKeysView, useKeysApi, useKeyStore } from '@/entities/keyring'
import {
  ownCertificateSerial,
  type StoredCertificate,
  verifyAccountCertificate,
} from '@/shared/crypto'
import { useClock } from '@/shared/lib'
import { resetConfirmed } from './identityReset'

/**
 * KEY-34, ADR 0061 (décisions 11 et 16) : vrai une fois la réinitialisation attestée (certificat servi signé par
 * l'Autorité épinglée et inscrit au journal, ancien certificat dans la liste de révocation vérifiée) ; faux pendant la
 * lecture et en cas de doute.
 */
export function useIdentityReset(owner: KeyOwner): boolean {
  const api = useKeysApi()
  const store = useKeyStore()
  const readCrl = useRevocationReader()
  const logged = useCertificateLogged()
  const clock = useClock()
  const query = useQuery({
    queryKey: ['identity-reset', owner.userId],
    queryFn: () => {
      let served: Promise<OwnKeysView | undefined> | undefined
      const servedKeys = () => (served ??= api.readOwnKeys(owner.userId))
      // Le certificat servi, vérifié une fois ; `undefined` sans certificat servi.
      let verified: Promise<StoredCertificate | undefined> | undefined
      const servedCertificate = () =>
        (verified ??= servedKeys().then((keys) =>
          keys === undefined
            ? undefined
            : verifyAccountCertificate(store, keys.certificate, owner, clock.now()),
        ))
      return resetConfirmed({
        ownSerial: () => ownCertificateSerial(store, owner.userId),
        servedSerial: async () => (await servedKeys())?.certificate.serial,
        servedVerified: async () => (await servedCertificate()) !== undefined,
        // ADR 0061 (décision 16) : la clé de l'Autorité est sur le serveur ; la réinitialisation doit être publique.
        servedLogged: async () => {
          const certificate = await servedCertificate()
          return certificate !== undefined && logged(owner.userId, certificate)
        },
        // La page vient d'une action de l'utilisateur (connexion, rechargement) : la liste peut se relire (AUTH-52).
        revokedAt: async (serial) => (await readCrl(true, clock.now())).revokedAt(serial) ?? null,
      })
    },
    retry: false,
  })
  return query.data === true
}
