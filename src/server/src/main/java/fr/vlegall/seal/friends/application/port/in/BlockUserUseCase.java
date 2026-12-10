package fr.vlegall.seal.friends.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.BlockOutcome;

/** FRD-12, ADR 0056 (décision 6) : bloquer un compte. */
public interface BlockUserUseCase {

    BlockOutcome block(UserId user, UserId target);
}
