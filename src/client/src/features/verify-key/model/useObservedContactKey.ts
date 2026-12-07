import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useContactRegistry } from '@/entities/contact'
import { useKeyStore } from '@/entities/keyring'
import { readUserKeys, useMessagesApi } from '@/entities/message'
import { chooseSubkey } from '@/shared/crypto'
import { useClock } from '@/shared/lib'
import { observeKeyChange } from './observeServedKey'

/**
 * KEY-52, ADR 0054 (décision 13) : à l'ouverture d'une directe, les clés servies du contact sont lues (cache des clés
 * de la session), vérifiées puis inscrites au registre ; la pastille et le panneau montrent sa clé avant le premier
 * message. Une fois par contact et par session. Échec fermé : une clé refusée n'entre pas au registre, rien ne s'affiche.
 */
export function useObservedContactKey(
  ownerId: string,
  contactId: string | undefined,
  choose: typeof chooseSubkey = chooseSubkey,
): void {
  const client = useQueryClient()
  const messages = useMessagesApi()
  const store = useKeyStore()
  const contacts = useContactRegistry(ownerId)
  const clock = useClock()
  useQuery({
    queryKey: ['contact-key-observed', ownerId, contactId],
    queryFn: async () => {
      if (contactId !== undefined) {
        await observeKeyChange(
          {
            store,
            contacts,
            userKeys: (userId) => readUserKeys(client, messages, userId, false),
            now: () => clock.now(),
            choose,
          },
          contactId,
        )
      }
      return true
    },
    enabled: contactId !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: false,
  })
}
