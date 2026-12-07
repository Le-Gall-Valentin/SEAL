// API croisée de keyring pour l'entité authority (ADR 0012, ADR 0029 point 8) : le trousseau de l'appareil, où
// l'Autorité est épinglée (KEY-11).
// KeyStoreProvider : réservé aux tests, qui fournissent leur trousseau ; le code n'utilise que useKeyStore.
export { KeyStoreProvider, useKeyStore } from '../model/keyStorePort'
