package fr.vlegall.seal.mfa.domain.model;

/** Issue de {@code disable} (AUTH-44, ADR 0055). */
public sealed interface TotpDeactivation {

    record Disabled() implements TotpDeactivation {}

    /** Aucun TOTP actif : 403 {@code FORBIDDEN}. */
    record NotEnabled() implements TotpDeactivation {}

    /** Code TOTP ou de secours faux, ou déjà utilisé : 422 {@code INVALID_CODE}. */
    record InvalidCode() implements TotpDeactivation {}
}
