// API croisée de keyring pour l'entité message (ADR 0012, ADR 0047) : les schémas des certificats et des clés servis
// (SEC-01), pour lire `keys/certificates/{serial}` et `users/{id}/keys` sans les dupliquer.
export type { CertificateView, OwnKeysView } from '../api/IKeysApi'
// KeyStoreProvider : réservé aux tests du moteur, qui fournissent leur trousseau ; le code n'utilise que useKeyStore.
export { KeyStoreProvider, useKeyStore } from '../model/keyStorePort'
export { CERTIFICATE, isoMillis, OWN_KEYS } from '../api/keySchemas'
