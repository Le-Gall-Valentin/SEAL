package fr.vlegall.seal.mfa.domain.model;

import java.util.Objects;

/** Issue de {@code setup} (AUTH-40, ADR 0055). */
public sealed interface TotpSetup {

    /** Secret en attente, en base32, et son URI {@code otpauth://} ; montrés jusqu'à l'activation seulement (AUTH-41). */
    record Ready(String secret, String uri) implements TotpSetup {

        public Ready {
            Objects.requireNonNull(secret, "secret");
            Objects.requireNonNull(uri, "uri");
        }

        @Override
        public String toString() {
            return "Ready[***]";
        }
    }

    /** Le TOTP est déjà actif : 403 {@code FORBIDDEN}. */
    record AlreadyEnabled() implements TotpSetup {}
}
