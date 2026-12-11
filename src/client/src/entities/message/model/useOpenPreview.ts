import { useCallback } from 'react'
import { useContactRegistry } from '@/entities/contact/@x/message'
import { useKeyStore } from '@/entities/keyring/@x/message'
import { useMountedActivityGate } from '@/shared/lib'
import type { PreviewSource } from './useConversationPreviews'
import { useOpeningSources } from './useOpeningSources'
import { type MessageView, openEntry, present } from './verifyIncoming'

/**
 * ACC-05, CNV-04 : ouvre la dernière enveloppe d'une conversation aux règles des aperçus de la liste (7.7), pour la
 * notification d'un message reçu. Rend `null` sans enveloppe ; le texte n'est jamais gardé (KEY-41). Un certificat
 * inconnu ne se lit qu'après une action récente (AUTH-52) : l'ouverture échoue alors, et l'appelant se rabat sur
 * « Nouveau message ».
 */
export function useOpenPreview(
  userId: string,
): (source: PreviewSource) => Promise<MessageView | null> {
  const store = useKeyStore()
  const contacts = useContactRegistry(userId)
  const gate = useMountedActivityGate()
  const sources = useOpeningSources(gate)
  return useCallback(
    async (source) => {
      const envelope = source.lastEnvelope
      if (envelope === null) {
        return null
      }
      const keyring = await store.loadKeyring(userId)
      // Échec fermé : sans trousseau, rien ne s'ouvre.
      if (keyring === undefined) {
        return null
      }
      const entry = await openEntry({ store, keyring, contacts, ...sources }, envelope, source.id)
      return present([entry], source)[0] ?? null
    },
    [store, userId, contacts, sources],
  )
}
