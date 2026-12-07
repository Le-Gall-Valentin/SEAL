// API publique de la tranche verify-key (ADR 0012, ADR 0054 décision 9) : vérification d'une clé (KEY-52).
export { useVerifyKey } from './model/useVerifyKey'
export { type KeyChangeDeps, observeKeyChange } from './model/observeServedKey'
export { useObservedContactKey } from './model/useObservedContactKey'
