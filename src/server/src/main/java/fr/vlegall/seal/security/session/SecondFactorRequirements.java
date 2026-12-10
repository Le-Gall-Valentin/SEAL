package fr.vlegall.seal.security.session;

import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.Optional;

/**
 * AUTH-24, ADR 0055 : le compte exige-t-il le facteur TOTP ? Fourni par le contexte {@code mfa} : {@code security} n'en
 * dépend pas (ADR 0008, règle 8). Relu à chaque requête, comme la version du mot de passe (ADR 0055, décision 13).
 */
@FunctionalInterface
public interface SecondFactorRequirements {

    /**
     * Date d'activation du TOTP actif du compte, vide sans TOTP actif. Un facteur TOTP émis avant elle ne compte pas
     * (ADR 0055, décision 14).
     */
    Optional<Instant> totpEnabledAt(UserId user);
}
