import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { useRevocationReader } from '@/entities/authority/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { type ActivityGate, useClock } from '@/shared/lib'
import { verifyTimestampToken } from '@/shared/crypto'
import type { StoredEnvelope } from '../api/IMessagesApi'
import { useMessagesApi } from './messagesPort'
import { DeferredOpening, readCertificate } from './openerSupport'
import type { OpenDeps } from './verifyIncoming'

/**
 * CDC 7.7 étape 6 (ADR 0049) : ce que l'ouverture lit hors de l'enveloppe, commun au fil et aux aperçus.
 * - `certificate` : certificat de l'émetteur, lu après une action seulement (AUTH-52) ;
 * - `timestamp` : jeton vérifié par l'Autorité épinglée (NR-03) ; sans Autorité épinglée, le message attend ;
 * - `revocation` : date de la CRL vérifiée (KEY-13, KEY-14), relue après une action une fois périmée.
 */
export function useOpeningSources(
  gate: Pick<ActivityGate, 'recent'>,
): Pick<OpenDeps, 'certificate' | 'timestamp' | 'revocation'> {
  const client = useQueryClient()
  const api = useMessagesApi()
  const store = useKeyStore()
  const clock = useClock()
  const readCrl = useRevocationReader()
  const certificate = useCallback(
    (serial: string) => readCertificate(client, api, serial, gate.recent()),
    [api, client, gate],
  )
  const timestamp = useCallback(
    async (item: StoredEnvelope) => {
      const authority = await store.loadAuthority()
      if (authority === undefined) {
        throw new DeferredOpening()
      }
      return verifyTimestampToken(item.timestampToken, authority, {
        envelope: item.envelope,
        serverReceivedAt: item.serverReceivedAt,
        serverSeq: item.serverSeq,
      })
    },
    [store],
  )
  const revocation = useCallback(
    async (serial: string) => (await readCrl(gate.recent(), clock.now())).revokedAt(serial) ?? null,
    [readCrl, gate, clock],
  )
  return useMemo(
    () => ({ certificate, timestamp, revocation }),
    [certificate, timestamp, revocation],
  )
}
