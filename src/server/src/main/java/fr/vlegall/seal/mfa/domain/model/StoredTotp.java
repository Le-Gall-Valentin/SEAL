package fr.vlegall.seal.mfa.domain.model;

import java.util.Objects;

/**
 * AUTH-40, AUTH-41 : secret TOTP enregistré d'un compte, chiffré par la clé serveur ; {@code enabled} faux tant que
 * l'activation n'est pas confirmée par un code (AUTH-44).
 */
public record StoredTotp(byte[] sealedSecret, boolean enabled) {

    public StoredTotp {
        Objects.requireNonNull(sealedSecret, "sealedSecret");
        sealedSecret = sealedSecret.clone();
    }

    @Override
    public byte[] sealedSecret() {
        return sealedSecret.clone();
    }
}
