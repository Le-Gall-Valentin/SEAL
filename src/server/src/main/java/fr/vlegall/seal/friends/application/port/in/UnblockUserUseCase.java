package fr.vlegall.seal.friends.application.port.in;

import fr.vlegall.seal.common.UserId;

/** FRD-12, ADR 0056 (décision 6) : débloquer un compte ; sans effet s'il ne l'était pas. */
public interface UnblockUserUseCase {

    void unblock(UserId user, UserId target);
}
