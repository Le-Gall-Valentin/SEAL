// API croisée de contact pour l'entité message (ADR 0012, ADR 0047) : le registre, que la réception consulte à
// l'étape 6 de 7.7 (KEY-50, KEY-51).
export type { ContactRegistry } from '../model/contactRegistry'
export type { Verdict } from '../model/registry'
export { useContactRegistry } from '../model/useContactRegistry'
