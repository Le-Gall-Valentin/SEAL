package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.identity.domain.model.SecondFactorStatus;

/**
 * AUTH-40, AUTH-43, ADR 0055 : état du second facteur du compte, tenu par le contexte {@code mfa}, rendu par
 * {@code GET /me}.
 */
public interface SecondFactorStatusPort {

    SecondFactorStatus status(UserId user);
}
