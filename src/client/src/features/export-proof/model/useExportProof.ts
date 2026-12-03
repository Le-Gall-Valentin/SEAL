import { useCallback } from 'react'
import { useKeyStore } from '@/entities/keyring'
import { type MessageView, useProofSource } from '@/entities/message'
import { buildProof } from '@/shared/crypto'
import { downloadText } from '@/shared/lib'

/**
 * NR-06, ADR 0049 (décision 14) : construit la preuve d'un message vérifié par le trousseau de l'appareil, puis la
 * remet à l'utilisateur sous `seal-preuve-{messageId}.json`. Rien ne part vers le réseau : la CEK ne quitte le module
 * cryptographique que dans ce fichier. Sans trousseau, sans message ou sans certificat lisible, aucun fichier.
 */
export function useExportProof(
  conversationId: string,
  me: string,
): (view: MessageView) => Promise<void> {
  const store = useKeyStore()
  const source = useProofSource(conversationId, me)
  return useCallback(
    async (view: MessageView) => {
      const keyring = await store.loadKeyring(me)
      if (keyring === undefined) {
        throw new Error('preuve : aucun trousseau sur cet appareil')
      }
      const proof = await buildProof(store, keyring, await source(view))
      downloadText(`seal-preuve-${view.messageId}.json`, proof)
    },
    [store, source, me],
  )
}
