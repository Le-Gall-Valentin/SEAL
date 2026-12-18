import { useQuery } from '@tanstack/react-query'
import { useRevocationReader } from '@/entities/authority'
import { type KeyOwner, type OwnKeysView, useKeysApi, useKeyStore } from '@/entities/keyring'
import { ownCertificateSerial, verifyAccountCertificate } from '@/shared/crypto'
import { useClock } from '@/shared/lib'
import { resetConfirmed } from './identityReset'

/**
 * KEY-34, ADR 0061 (décision 11) : vrai une fois la réinitialisation attestée (certificat servi signé par l'Autorité
 * épinglée, ancien certificat dans la liste de révocation vérifiée) ; faux pendant la lecture et en cas de doute.
 */
export function useIdentityReset(owner: KeyOwner): boolean {
  const api = useKeysApi()
  const store = useKeyStore()
  const readCrl = useRevocationReader()
  const clock = useClock()
  const query = useQuery({
    queryKey: ['identity-reset', owner.userId],
    queryFn: () => {
      let served: Promise<OwnKeysView | undefined> | undefined
      const servedKeys = () => (served ??= api.readOwnKeys(owner.userId))
      return resetConfirmed({
        ownSerial: () => ownCertificateSerial(store, owner.userId),
        servedSerial: async () => (await servedKeys())?.certificate.serial,
        servedVerified: async () => {
          const keys = await servedKeys()
          if (keys === undefined) {
            return false
          }
          await verifyAccountCertificate(store, keys.certificate, owner, clock.now())
          return true
        },
        // La page vient d'une action de l'utilisateur (connexion, rechargement) : la liste peut se relire (AUTH-52).
        revokedAt: async (serial) => (await readCrl(true, clock.now())).revokedAt(serial) ?? null,
      })
    },
    retry: false,
  })
  return query.data === true
}
