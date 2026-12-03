// API croisée de keyring pour l'entité authority (ADR 0012, ADR 0029 point 8) : le trousseau de l'appareil, où
// l'Autorité est épinglée (KEY-11).
export { useKeyStore } from '../model/keyStorePort'
// KEY-13 : dates servies en ISO 8601, ramenées en millisecondes (liste de révocation, ADR 0049).
export { isoMillis } from '../api/keySchemas'
