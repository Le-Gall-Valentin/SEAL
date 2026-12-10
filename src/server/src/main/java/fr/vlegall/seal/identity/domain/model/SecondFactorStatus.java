package fr.vlegall.seal.identity.domain.model;

/**
 * AUTH-40, AUTH-43, ADR 0055 (décision 14) : l'état du second facteur que rend {@code GET /me} : TOTP actif, et codes
 * de secours non utilisés (0 sans TOTP actif).
 */
public record SecondFactorStatus(boolean totpEnabled, int recoveryCodesLeft) {

    public SecondFactorStatus {
        if (recoveryCodesLeft < 0 || (!totpEnabled && recoveryCodesLeft != 0)) {
            throw new IllegalArgumentException("codes de secours hors d'un TOTP actif");
        }
    }
}
