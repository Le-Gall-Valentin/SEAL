import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { useContactRegistry } from '@/entities/contact'
import { recordSentSeq } from '@/entities/conversation'
import { useIsFriend } from '@/entities/friend'
import { recheckKeys, useKeyStore } from '@/entities/keyring'
import { readUserKeys, useMessagesApi } from '@/entities/message'
import { ownCertificateSerial } from '@/shared/crypto'
import { useClock } from '@/shared/lib'
import { createSeqReservations } from './seqReservations'
import { type SendResult, type SendTarget, sendMessage } from './sendMessage'
import { useSendMessageApi } from './sendMessagePort'

/**
 * CDC 7.5 : l'envoi, action de l'utilisateur. Le dernier `senderSeq` envoyé par cet appareil est gardé par conversation
 * (ADR 0046, décision 3) ; une identité remplacée relit la garde des clés (KEY-34, ADR 0047 point 6).
 */
export function useSendMessage(
  userId: string,
  readTarget: () => Promise<SendTarget>,
): (target: SendTarget, body: string) => Promise<SendResult> {
  const transport = useSendMessageApi()
  const messages = useMessagesApi()
  const store = useKeyStore()
  const contacts = useContactRegistry(userId)
  const client = useQueryClient()
  const clock = useClock()
  const isFriend = useIsFriend()
  // ADR 0046 décision 3 : les senderSeq réservés par cet appareil, par conversation ; MSG-26 : un envoi refusé rend le sien.
  const seqs = useRef(createSeqReservations())

  return useCallback(
    async (target, body) => {
      const identityReplaced = () => {
        void recheckKeys(client, userId)
      }
      const keyring = await store.loadKeyring(userId)
      if (keyring === undefined) {
        identityReplaced()
        return { ok: false, reason: 'identity_replaced' }
      }
      const result = await sendMessage(
        {
          store,
          keyring,
          now: () => clock.now(),
          ownSerial: () => ownCertificateSerial(store, userId),
          userKeys: (memberId, fresh) => readUserKeys(client, messages, memberId, fresh),
          contacts,
          readTarget,
          reserveSeq: (current) => seqs.current.reserve(current),
          releaseSeq: (current, senderSeq) => {
            seqs.current.release(current, senderSeq)
          },
          transmit: (envelope, senderSeq) => transport.transmit(envelope, senderSeq),
          identityReplaced,
          isFriend,
        },
        target,
        body,
      )
      if (result.ok) {
        recordSentSeq(client, target.id, result.senderSeq)
      }
      return result
    },
    [client, clock, contacts, isFriend, messages, readTarget, store, transport, userId],
  )
}
