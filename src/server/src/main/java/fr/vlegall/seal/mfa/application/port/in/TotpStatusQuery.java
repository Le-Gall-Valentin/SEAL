package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Optional;

/**
 * AUTH-24, ADR 0055 : le compte a-t-il un TOTP actif, et depuis quand ? Lu à chaque requête par {@code security} et
 * rendu par {@code GET /me} ({@code totpEnabled}). Appelé depuis un autre contexte, la signature ne porte que
 * {@link UserId}.
 */
public interface TotpStatusQuery {

    /** Date d'activation du TOTP actif, vide sans TOTP actif (ADR 0055, décision 14). */
    Optional<Instant> totpEnabledAt(UserId user);

    default boolean totpEnabled(UserId user) {
        return totpEnabledAt(user).isPresent();
    }

    /** AUTH-43, ADR 0055 (décision 14) : codes de secours non utilisés, 0 sans TOTP actif. */
    int recoveryCodesLeft(UserId user);
}
