import type { QueryClient } from '@tanstack/react-query'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { type KeyStore, type VerifiedCrl, verifyCrl } from '@/shared/crypto'
import { useKeyStore } from '@/entities/keyring/@x/authority'
import type { IAuthorityApi } from '../api/IAuthorityApi'
import { useAuthorityApi } from './authorityApiPort'
import { AUTHORITY_QUERY_KEY } from './useAuthorityCheck'

export const REVOCATION_LIST_KEY = ['authority', 'crl'] as const

/** KEY-13, AUTH-52 : liste absente ou périmée, sans action récente pour la relire ; le message reste `pending`. */
export class StaleRevocationListError extends Error {
  override readonly name = 'StaleRevocationListError'
}

/** KEY-11, ADR 0049 (décision 8) : liste que l'Autorité épinglée n'a pas signée ; l'application se bloque. */
export class InvalidRevocationListError extends Error {
  override readonly name = 'InvalidRevocationListError'
}

/**
 * KEY-13, ADR 0049 (décisions 7 et 8) : la liste de révocation vérifiée. Gardée en cache jusqu'à son `nextUpdate` ;
 * absente ou périmée, elle ne se relit qu'après une action de moins d'une minute (`recent`, AUTH-52), sinon
 * {@link StaleRevocationListError}. Une liste mal signée marque l'Autorité `invalid`, ce qui bloque l'application.
 */
export async function readRevocationList(
  client: QueryClient,
  api: IAuthorityApi,
  store: KeyStore,
  recent: boolean,
  now: number,
): Promise<VerifiedCrl> {
  const cached = client.getQueryData<VerifiedCrl>(REVOCATION_LIST_KEY)
  if (cached !== undefined && now < cached.nextUpdate) {
    return cached
  }
  if (!recent) {
    throw new StaleRevocationListError()
  }
  const crl = await client.query({
    queryKey: REVOCATION_LIST_KEY,
    queryFn: async ({ signal }) => {
      const authority = await store.loadAuthority()
      if (authority === undefined) {
        throw new StaleRevocationListError()
      }
      const verified = await verifyCrl(await api.fetchRevocationList(signal), authority)
      if (verified === undefined) {
        client.setQueryData(AUTHORITY_QUERY_KEY, 'invalid')
        throw new InvalidRevocationListError()
      }
      return verified
    },
    staleTime: 0,
  })
  if (now >= crl.nextUpdate) {
    throw new StaleRevocationListError()
  }
  return crl
}

/** KEY-13 : la lecture ci-dessus, liée au cache, au port et au trousseau de l'application. */
export function useRevocationReader(): (recent: boolean, now: number) => Promise<VerifiedCrl> {
  const client = useQueryClient()
  const api = useAuthorityApi()
  const store = useKeyStore()
  return useCallback(
    (recent: boolean, now: number) => readRevocationList(client, api, store, recent, now),
    [client, api, store],
  )
}
