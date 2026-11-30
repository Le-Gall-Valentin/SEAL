// API croisée de keyring pour l'entité contact (ADR 0012, ADR 0043 point 11) : le trousseau de l'appareil, où vit le
// registre des contacts (KEY-50).
// KeyStoreProvider : réservé aux tests, qui fournissent leur trousseau ; le code n'utilise que useKeyStore.
export { KeyStoreProvider, useKeyStore } from '../model/keyStorePort'
