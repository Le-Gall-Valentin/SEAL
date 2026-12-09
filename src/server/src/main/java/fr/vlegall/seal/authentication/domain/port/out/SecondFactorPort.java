package fr.vlegall.seal.authentication.domain.port.out;

import fr.vlegall.seal.common.UserId;

/** AUTH-55, ADR 0055 : vérification d'un code TOTP par le contexte {@code mfa}. */
public interface SecondFactorPort {

    boolean verifyTotp(UserId user, String code);
}
