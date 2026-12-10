package fr.vlegall.seal.mfa.domain.model;

import java.util.List;

/** Issue de {@code recovery-codes} (AUTH-43, ADR 0055). */
public sealed interface RecoveryCodesRenewal {

    /** Les 10 nouveaux codes ; les anciens ne valent plus. */
    record Regenerated(List<String> recoveryCodes) implements RecoveryCodesRenewal {

        public Regenerated {
            recoveryCodes = List.copyOf(recoveryCodes);
        }

        @Override
        public String toString() {
            return "Regenerated[***]";
        }
    }

    /** Aucun TOTP actif : 403 {@code FORBIDDEN}. */
    record NotEnabled() implements RecoveryCodesRenewal {}
}
