package fr.vlegall.seal.friends.application.port.in;

import fr.vlegall.seal.common.UserId;

/** ACC-07, ADR 0055 : efface amitiés, invitations et blocages du compte supprimé, dans la transaction de l'appelant. */
public interface EraseFriendsUseCase {

    void wipe(UserId user);
}
