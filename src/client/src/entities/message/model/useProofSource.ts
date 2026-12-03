import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { type ProofReceipt, type ProofSource, verifyReceiptFrom } from '@/shared/crypto'
import type { ReceiptView } from '../api/IMessagesApi'
import { type MessagesCache, messagesKey } from './messageCache'
import { useMessagesApi } from './messagesPort'
import { readCertificate } from './openerSupport'
import { receiptsKey } from './receiptsCache'
import type { MessageView } from './verifyIncoming'

/**
 * NR-06, ADR 0049 (décisions 14 et 15) : ce que la preuve d'un message vérifié rassemble, après l'action de
 * l'utilisateur (« Exporter une preuve ») : son enveloppe et son jeton tels que servis, le certificat de l'émetteur,
 * et, pour un de ses messages, les seuls accusés dont le certificat et la signature se vérifient, avec ce certificat.
 * Un message absent du fil chargé, ou un certificat illisible, ne donne aucune preuve.
 */
export function useProofSource(
  conversationId: string,
  me: string,
): (view: MessageView) => Promise<ProofSource> {
  const client = useQueryClient()
  const api = useMessagesApi()
  const store = useKeyStore()
  return useCallback(
    async (view: MessageView) => {
      const item = client
        .getQueryData<MessagesCache>(messagesKey(conversationId))
        ?.items.find(
          (candidate) =>
            typeof candidate.envelope['messageId'] === 'string' &&
            candidate.envelope['messageId'].toLowerCase() === view.messageId,
        )
      const serial = item?.envelope['senderCertSerial']
      if (item === undefined || typeof serial !== 'string' || view.payloadHash === null) {
        throw new Error('preuve : message absent du fil')
      }
      const recorded = await readCertificate(client, api, serial, true)
      if (recorded === undefined) {
        throw new Error('preuve : certificat de l’émetteur illisible')
      }
      // La preuve porte le certificat signé seul ; la révocation, le vérificateur la reçoit à part (CDC 9, étape 4).
      const senderCertificate = {
        serial: recorded.serial,
        issuerKeyId: recorded.issuerKeyId,
        subjectId: recorded.subjectId,
        username: recorded.username,
        ikPublic: recorded.ikPublic,
        notBefore: recorded.notBefore,
        notAfter: recorded.notAfter,
        usage: recorded.usage,
        signature: recorded.signature,
      }
      const own = view.senderId === me.toLowerCase()
      const cached = own
        ? (client.getQueryData<readonly ReceiptView[]>(receiptsKey(view.messageId)) ?? [])
        : []
      const receipts: ProofReceipt[] = []
      for (const receipt of cached) {
        const certificate = await readCertificate(client, api, receipt.recipientCertSerial, true)
        if (certificate === undefined) {
          continue
        }
        const { revokedAt, ...recipientCertificate } = certificate
        if (
          await verifyReceiptFrom(
            store,
            receipt,
            { certificate: recipientCertificate, revokedAt },
            view.payloadHash,
          )
        ) {
          receipts.push({ ...receipt, recipientCertificate })
        }
      }
      return {
        envelope: item.envelope,
        timestampToken: item.timestampToken,
        senderCertificate,
        receipts,
      }
    },
    [client, api, store, conversationId, me],
  )
}
