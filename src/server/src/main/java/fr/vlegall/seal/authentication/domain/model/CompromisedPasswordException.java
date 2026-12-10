package fr.vlegall.seal.authentication.domain.model;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;

/** AUTH-12, ADR 0055 : le nouveau mot de passe a fuité ; 422 {@code PASSWORD_COMPROMISED}. */
public final class CompromisedPasswordException extends SealException {

    private static final long serialVersionUID = 1L;

    public CompromisedPasswordException() {
        super(ErrorCode.PASSWORD_COMPROMISED);
    }
}
