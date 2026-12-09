package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpDeactivation;

/** AUTH-44 : désactive le TOTP, en mode sudo, par un code TOTP ou de secours. */
public interface DisableTotpUseCase {

    TotpDeactivation disable(UserId user, String code);
}
