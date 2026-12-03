import type { QueryClient } from '@tanstack/react-query'
import type { ServedCertificate } from '@/shared/crypto'
import type { IMessagesApi, RecordedCertificate } from '../api/IMessagesApi'
import { certificateKey } from './messageCache'

/** AUTH-52 : un certificat inconnu attend une action de l'utilisateur ; le message reste `pending`. */
export class DeferredOpening extends Error {
  override readonly name = 'DeferredOpening'
}

/**
 * CDC 7.7 étape 6 : le certificat d'un numéro de série, gardé dans le cache de requêtes. Un certificat absent du cache
 * ne se lit qu'après une action récente (`recent`), sinon {@link DeferredOpening} (AUTH-52). TanStack refuse
 * `undefined` : un 404 se garde en `null`, puis redevient `undefined`.
 */
export async function readCertificate(
  client: QueryClient,
  api: IMessagesApi,
  serial: string,
  recent: boolean,
): Promise<RecordedCertificate | undefined> {
  const key = certificateKey(serial)
  const state = client.getQueryState(key)
  const cached = state?.data !== undefined && !state.isInvalidated
  if (!cached && !recent) {
    throw new DeferredOpening()
  }
  const recorded = await client.query({
    queryKey: key,
    queryFn: async ({ signal }) => (await api.certificate(serial, signal)) ?? null,
    staleTime: Number.POSITIVE_INFINITY,
  })
  return recorded ?? undefined
}

/** Le certificat signé, tel que l'Autorité l'a émis, et à part la révocation que le serveur sert avec lui. */
export function splitRevocation({ revokedAt, ...certificate }: RecordedCertificate): {
  readonly certificate: ServedCertificate
  readonly revokedAt: number | null
} {
  return { certificate, revokedAt }
}
