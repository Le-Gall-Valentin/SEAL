package fr.vlegall.archfixture.beta.infrastructure.security;

import fr.vlegall.archfixture.common.DataKey;

/** Interdit : un autre contexte que mfa lit la clé serveur. */
public class DataKeyReader {
    byte[] read(DataKey key) {
        return key.value();
    }
}
