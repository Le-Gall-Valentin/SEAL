package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpSetup;

/** AUTH-40, AUTH-55 : nouveau secret en attente et son URI, en mode sudo. */
public interface SetupTotpUseCase {

    TotpSetup begin(UserId user);
}
