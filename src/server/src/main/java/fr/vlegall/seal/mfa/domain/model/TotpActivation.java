package fr.vlegall.seal.mfa.domain.model;

import java.util.List;

/** Issue de {@code enable} (AUTH-43, AUTH-44, ADR 0055). */
public sealed interface TotpActivation {

    /** TOTP actif ; les 10 codes de secours, montrés une seule fois. */
    record Enabled(List<String> recoveryCodes) implements TotpActivation {

        public Enabled {
            recoveryCodes = List.copyOf(recoveryCodes);
        }

        @Override
        public String toString() {
            return "Enabled[***]";
        }
    }

    /** Aucun secret en attente : 422 {@code CODE_EXPIRED}. */
    record NoPendingSecret() implements TotpActivation {}

    /** Code faux : 422 {@code INVALID_CODE}. */
    record InvalidCode() implements TotpActivation {}

    /** Le TOTP est déjà actif : 403 {@code FORBIDDEN}. */
    record AlreadyEnabled() implements TotpActivation {}
}
