import { useCallback } from 'react'
import { useContactRegistry } from '@/entities/contact'

/**
 * KEY-51, ADR 0047 décision 12 : l'utilisateur accepte la nouvelle clé d'un contact, celle qu'on lui a montrée
 * (`shownIkPublic`, lue dans la vue du message `key_changed`). Une autre clé arrivée depuis reste en attente. Une clé
 * adoptée fait rejuger les messages de l'émetteur (`rejudge`, fourni par la conversation ouverte). Rend vrai si la
 * clé est adoptée.
 */
export function useAcceptKeyChange(
  ownerId: string,
  rejudge: (senderId: string) => Promise<void> | void,
): (senderId: string, shownIkPublic: Uint8Array) => Promise<boolean> {
  const contacts = useContactRegistry(ownerId)
  return useCallback(
    async (senderId, shownIkPublic) => {
      const adopted = await contacts.accept(senderId, shownIkPublic)
      if (adopted) {
        await rejudge(senderId)
      }
      return adopted
    },
    [contacts, rejudge],
  )
}
