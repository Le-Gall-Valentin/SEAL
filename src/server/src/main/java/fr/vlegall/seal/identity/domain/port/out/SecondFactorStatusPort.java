package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;

/** AUTH-40, ADR 0055 : état du TOTP du compte, tenu par le contexte {@code mfa}, rendu par {@code GET /me}. */
public interface SecondFactorStatusPort {

    boolean totpEnabled(UserId user);
}
