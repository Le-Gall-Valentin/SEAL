package fr.vlegall.archfixture.mfa.infrastructure.crypto;

import fr.vlegall.archfixture.common.DataKey;

/** Permis : le contexte mfa chiffre le secret TOTP avec la clé serveur. */
public class SecretSealing {
    int length(DataKey key) {
        return key.value().length;
    }
}
