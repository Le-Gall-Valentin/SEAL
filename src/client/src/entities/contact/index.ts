// API publique de la tranche contact (ADR 0012, ADR 0047) : registre des contacts de l'appareil (KEY-50, KEY-51).
export type { ContactRegistry } from './model/contactRegistry'
export type { Verdict } from './model/registry'
export { type ContactKey, useContactKeys } from './model/useContactKeys'
export { useContactRegistry } from './model/useContactRegistry'
export { useContactsVersion } from './model/contactsVersion'
export { usePendingKeyChanges } from './model/usePendingKeyChanges'
