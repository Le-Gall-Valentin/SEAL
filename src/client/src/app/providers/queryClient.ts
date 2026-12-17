import {
  focusManager,
  hashKey,
  MutationCache,
  QueryCache,
  QueryClient,
} from '@tanstack/react-query'
import { SECURITY_EVENTS_QUERY_KEY } from '@/entities/security-event'
import { endSession, refreshSession, SESSION_QUERY_KEY } from '@/entities/session'
import { isMfaRequired, isUnauthenticated } from '@/shared/lib'
import { listenToFocus } from './focusListener'

/**
 * État serveur du client (CDC, section 4), créé une fois par la racine de composition.
 *
 * - Rien n'est rejoué tout seul : un refus ne change pas au second essai, et une connexion rejouée consommerait deux
 *   fois la limite de débit (SEC-10).
 * - AUTH-53, ADR 0023 : une requête qui découvre la session perdue (UNAUTHENTICATED) termine la session du client ; les
 *   gardes de route ramènent alors à la connexion.
 * - AUTH-24, ADR 0055 : une requête refusée faute du code TOTP (activé depuis une autre session) fait relire /me ; les
 *   gardes de route mènent alors à la double authentification.
 * - CDC 3, ADR 0035 : une mutation garde ses variables, mots de passe compris ; elle est oubliée dès qu'aucun écran ne
 *   la suit plus, au lieu des 5 minutes par défaut.
 * - AUTH-52, ADR 0043 (point 4) : le retour du réseau ne relit rien de lui-même ; une page laissée ouverte expire. Le
 *   rattrapage passe par la reconnexion du temps réel, sous la garde d'activité.
 * - ADR 0056 (décision 20) : le retour du focus sur la fenêtre relit, pas seulement le retour de l'onglet visible.
 * - ACC-08, ADR 0058 (décision 10) : toute mutation, réussie ou refusée, peut écrire au journal de sécurité ; le journal
 *   affiché est relu aussitôt, et celui qui ne l'est pas le sera à sa prochaine ouverture.
 */
export function createQueryClient(): QueryClient {
  focusManager.setEventListener(listenToFocus)
  // fromSession : le refus vient de /me lui-même ; le relire encore bouclerait.
  const onError = (error: unknown, fromSession = false) => {
    if (isUnauthenticated(error)) {
      endSession(client)
    } else if (isMfaRequired(error) && !fromSession) {
      void refreshSession(client)
    }
  }
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        onError(error, hashKey(query.queryKey) === hashKey(SESSION_QUERY_KEY))
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        onError(error)
      },
      onSettled: () => {
        void client.invalidateQueries({ queryKey: SECURITY_EVENTS_QUERY_KEY })
      },
    }),
    defaultOptions: {
      queries: { retry: false, refetchOnReconnect: false },
      mutations: { retry: false, gcTime: 0 },
    },
  })
  return client
}
