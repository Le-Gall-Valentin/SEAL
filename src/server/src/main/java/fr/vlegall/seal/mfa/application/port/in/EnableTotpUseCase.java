package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpActivation;

/** AUTH-44 : active le secret en attente par un code valide. */
public interface EnableTotpUseCase {

    TotpActivation enable(UserId user, String code);
}
