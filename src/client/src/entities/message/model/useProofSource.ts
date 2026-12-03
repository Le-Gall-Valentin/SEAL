import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useRevocationReader } from '@/entities/authority/@x/message'
import { useContactRegistry } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { type ProofReceipt, type ProofSource } from '@/shared/crypto'
import { useClock } from '@/shared/lib'
import type { ReceiptView } from '../api/IMessagesApi'
import { type MessagesCache, messagesKey } from './messageCache'
import { useMessagesApi } from './messagesPort'
import { readCertificate, splitRevocation } from './openerSupport'
import { receiptsKey } from './receiptsCache'
import { trustedReceipt } from './receiptTrust'
import type { MessageView } from './verifyIncoming'

/**
 * NR-06, ADR 0049 (décisions 14 et 15) : ce que la preuve d'un message vérifié rassemble, après l'action de
 * l'utilisateur (« Exporter une preuve ») : son enveloppe et son jeton tels que servis, le certificat de l'émetteur,
 * et, pour un de ses messages, les seuls accusés que l'émetteur croit (receiptTrust), avec le certificat qui les vérifie.
 * Un message absent du fil chargé, ou un certificat illisible, ne donne aucune preuve.
 */
export function useProofSource(
  conversationId: string,
  me: string,
): (view: MessageView) => Promise<ProofSource> {
  const client = useQueryClient()
  const api = useMessagesApi()
  const store = useKeyStore()
  const contacts = useContactRegistry(me)
  const readCrl = useRevocationReader()
  const clock = useClock()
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
      const senderCertificate = splitRevocation(recorded).certificate
      const own = view.senderId === me.toLowerCase()
      const cached = own
        ? (client.getQueryData<readonly ReceiptView[]>(receiptsKey(view.messageId)) ?? [])
        : []
      const subject = {
        messageId: view.messageId,
        senderId: me.toLowerCase(),
        serverReceivedAt: view.serverReceivedAt,
        payloadHash: view.payloadHash,
        recipientIds: view.recipientIds ?? [],
      }
      const deps = {
        store,
        contacts,
        certificate: (recipientSerial: string) =>
          readCertificate(client, api, recipientSerial, true),
        revocation: async (recipientSerial: string) =>
          (await readCrl(true, clock.now())).revokedAt(recipientSerial) ?? null,
      }
      // ADR 0049 (décisions 15, 19 et 22) : les seuls accusés que l'émetteur croit, avec le certificat qui les vérifie.
      const receipts: ProofReceipt[] = []
      for (const receipt of cached) {
        const recipientCertificate = await trustedReceipt(deps, receipt, subject)
        if (recipientCertificate !== null) {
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
    [client, api, store, contacts, readCrl, clock, conversationId, me],
  )
}
