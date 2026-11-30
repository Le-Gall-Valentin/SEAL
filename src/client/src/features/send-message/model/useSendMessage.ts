import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { useContactRegistry } from '@/entities/contact'
import { recheckKeys, useKeyStore } from '@/entities/keyring'
import { useMessagesApi, userKeysKey } from '@/entities/message'
import { useRealtimeApi } from '@/entities/session'
import { ownCertificateSerial } from '@/shared/crypto'
import { useClock } from '@/shared/lib'
import { createSendMessageApi } from '../api/sendMessageApi'
import { type SendResult, type SendTarget, sendMessage } from './sendMessage'

/**
 * CDC 7.5 : l'envoi, action de l'utilisateur. Le dernier `senderSeq` envoyé par cet appareil est gardé par conversation
 * (ADR 0046, décision 3) ; une identité remplacée relit la garde des clés (KEY-34, ADR 0047 point 6).
 */
export function useSendMessage(
  userId: string,
  readTarget: () => Promise<SendTarget>,
): (target: SendTarget, body: string) => Promise<SendResult> {
  const realtime = useRealtimeApi()
  const messages = useMessagesApi()
  const store = useKeyStore()
  const contacts = useContactRegistry(userId)
  const client = useQueryClient()
  const clock = useClock()
  const lastSent = useRef(new Map<string, number>())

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
      const transport = createSendMessageApi(realtime)
      const result = await sendMessage(
        {
          store,
          keyring,
          now: () => clock.now(),
          ownSerial: () => ownCertificateSerial(store, userId),
          userKeys: (memberId, fresh) =>
            client.query({
              queryKey: userKeysKey(memberId),
              queryFn: ({ signal }) => messages.userKeys(memberId, signal),
              staleTime: fresh ? 0 : Number.POSITIVE_INFINITY,
            }),
          contacts,
          readTarget,
          transmit: (envelope, senderSeq) => transport.transmit(envelope, senderSeq),
          identityReplaced,
        },
        target,
        body,
        lastSent.current.get(target.id) ?? null,
      )
      if (result.ok) {
        lastSent.current.set(target.id, result.senderSeq)
      }
      return result
    },
    [client, clock, contacts, messages, readTarget, realtime, store, userId],
  )
}
