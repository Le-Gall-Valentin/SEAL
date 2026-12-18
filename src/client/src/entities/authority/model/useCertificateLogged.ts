import { useCallback } from 'react'
import { certificateLogged, type StoredCertificate } from '@/shared/crypto'
import { useKeyStore } from '@/entities/keyring/@x/authority'
import { useAuthorityApi } from './authorityApiPort'
import { transparencySource } from './transparencySource'

/**
 * KEY-34, ADR 0061 (décision 16) : `certificate`, déjà vérifié, figure-t-il au journal de transparence de `ownerId`,
 * sous une tête signée qui prolonge la dernière retenue (KEY-15) ? Lecture seule, sans retenir de tête.
 */
export function useCertificateLogged(): (
  ownerId: string,
  certificate: StoredCertificate,
) => Promise<boolean> {
  const api = useAuthorityApi()
  const store = useKeyStore()
  return useCallback(
    (ownerId, certificate) =>
      certificateLogged(store, ownerId, certificate, transparencySource(api)),
    [api, store],
  )
}
