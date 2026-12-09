package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.RecoveryCodesRenewal;

/** AUTH-43 : 10 nouveaux codes de secours, en mode sudo ; les anciens ne valent plus. */
public interface RegenerateRecoveryCodesUseCase {

    RecoveryCodesRenewal regenerate(UserId user);
}
