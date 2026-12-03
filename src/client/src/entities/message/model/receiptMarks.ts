/** NR-04 : ce que l'émetteur montre sous son message, d'après les accusés vérifiés (maquette Conv-Ordinateur). */
export type ReceiptMark = 'delivered' | 'read'

/**
 * NR-04, ADR 0049 (décision 13) : « Distribué » quand chaque autre destinataire signé a un accusé vérifié (DELIVERED
 * ou READ), « Lu » quand chacun a un READ vérifié ; sinon rien. Un accusé d'un autre compte ne compte pas.
 */
export function markOf(
  recipientIds: readonly string[],
  me: string,
  verified: readonly { readonly recipientId: string; readonly kind: 1 | 2 }[],
): ReceiptMark | null {
  const others = recipientIds.filter((recipient) => recipient !== me.toLowerCase())
  if (others.length === 0) {
    return null
  }
  const kinds = (recipient: string) =>
    verified.filter((receipt) => receipt.recipientId === recipient).map((receipt) => receipt.kind)
  if (others.every((recipient) => kinds(recipient).includes(2))) {
    return 'read'
  }
  return others.every((recipient) => kinds(recipient).length > 0) ? 'delivered' : null
}
