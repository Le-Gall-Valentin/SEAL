package fr.vlegall.seal.security.session;

import fr.vlegall.seal.common.UserId;

/**
 * AUTH-24, ADR 0055 : le compte exige-t-il le facteur TOTP ? Fourni par le contexte {@code mfa} : {@code security} n'en
 * dépend pas (ADR 0008, règle 8). Relu à chaque requête, comme la version du mot de passe (ADR 0055, décision 13).
 */
@FunctionalInterface
public interface SecondFactorRequirements {

    /** Vrai si le compte a un TOTP actif. */
    boolean requiresTotp(UserId user);
}
