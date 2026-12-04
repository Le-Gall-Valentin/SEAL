import type { QueryClient } from '@tanstack/react-query'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { type KeyStore, type VerifiedCrl, verifyCrl } from '@/shared/crypto'
import { useKeyStore } from '@/entities/keyring/@x/authority'
import type { IAuthorityApi } from '../api/IAuthorityApi'
import { useAuthorityApi } from './authorityApiPort'
import { blockOnInvalidList } from './authorityState'

export const REVOCATION_LIST_KEY = ['authority', 'crl'] as const

/** KEY-13, AUTH-52 : liste absente ou périmée, sans action récente pour la relire ; le message reste `pending`. */
export class StaleRevocationListError extends Error {
  override readonly name = 'StaleRevocationListError'
}

/** KEY-11, ADR 0049 (décision 8) : liste que l'Autorité épinglée n'a pas signée ; l'application se bloque. */
export class InvalidRevocationListError extends Error {
  override readonly name = 'InvalidRevocationListError'
}

/** La liste vérifiée et l'heure de l'appareil à sa lecture (ADR 0049, décision 21). */
interface ReadList {
  readonly crl: VerifiedCrl
  readonly readAt: number
}

/** ADR 0049 (décision 21) : fraîche pendant sa durée signée, comptée sur l'horloge de l'appareil depuis sa lecture. */
function fresh(read: ReadList, now: number): boolean {
  return now >= read.readAt && now - read.readAt < read.crl.nextUpdate - read.crl.issuedAt
}

/**
 * KEY-13, ADR 0049 (décisions 7, 8, 18 et 21) : la liste de révocation vérifiée, lue quand une vérification en a
 * besoin. Gardée en cache pendant sa durée signée, comptée depuis sa lecture sur l'horloge de l'appareil (une horloge
 * décalée ne la rend pas périmée) ; absente ou périmée, elle ne se relit qu'après une action de moins d'une minute
 * (`recent`, AUTH-52), sinon {@link StaleRevocationListError}. Une liste mal signée marque l'Autorité `invalid`, ce qui
 * bloque l'application pour toute la page.
 */
export async function readRevocationList(
  client: QueryClient,
  api: IAuthorityApi,
  store: KeyStore,
  recent: boolean,
  now: number,
): Promise<VerifiedCrl> {
  const cached = client.getQueryData<ReadList>(REVOCATION_LIST_KEY)
  if (cached !== undefined && fresh(cached, now)) {
    return cached.crl
  }
  if (!recent) {
    throw new StaleRevocationListError()
  }
  const read = await client.query({
    queryKey: REVOCATION_LIST_KEY,
    queryFn: async ({ signal }): Promise<ReadList> => {
      const authority = await store.loadAuthority()
      if (authority === undefined) {
        throw new StaleRevocationListError()
      }
      const verified = await verifyCrl(await api.fetchRevocationList(signal), authority)
      if (verified === undefined) {
        blockOnInvalidList(client)
        throw new InvalidRevocationListError()
      }
      return { crl: verified, readAt: now }
    },
    staleTime: 0,
    // Audit F5 : sans écran qui l'observe, TanStack la supprimerait après cinq minutes ; elle vaut une heure.
    gcTime: Number.POSITIVE_INFINITY,
  })
  if (!fresh(read, now)) {
    throw new StaleRevocationListError()
  }
  return read.crl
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

/**
 * ADR 0052 (décision 6) : l'émission de la liste vérifiée en cache, ou `undefined` ; change quand une nouvelle liste
 * est lue, pour que les verdicts qui en dépendent se rejugent. N'en lit jamais une (AUTH-52).
 */
export function useRevocationListIssuedAt(): number | undefined {
  return useQuery({
    queryKey: REVOCATION_LIST_KEY,
    queryFn: skipToken,
    select: (read: ReadList) => read.crl.issuedAt,
  }).data
}
