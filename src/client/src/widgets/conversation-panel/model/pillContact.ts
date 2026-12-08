import type { ContactKey } from '@/entities/contact'

/**
 * KEY-52, ADR 0054 (décision 6) : le contact que montre la pastille de clé. En directe, le contact ; en groupe, le
 * premier des `others` dont une nouvelle clé attend (KEY-51). Échec fermé : sans clé connue, aucune pastille.
 */
export function pillContact(
  direct: boolean,
  others: readonly string[],
  keys: ReadonlyMap<string, ContactKey>,
): { readonly userId: string; readonly key: ContactKey } | undefined {
  const userId = direct ? others[0] : others.find((other) => keys.get(other)?.status === 'changed')
  const key = userId === undefined ? undefined : keys.get(userId)
  return userId === undefined || key === undefined ? undefined : { userId, key }
}
