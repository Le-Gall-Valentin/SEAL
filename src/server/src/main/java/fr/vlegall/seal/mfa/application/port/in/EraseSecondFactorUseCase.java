package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;

/** ACC-07, ADR 0055 : efface le TOTP et les codes de secours du compte supprimé, dans la transaction de l'appelant. */
public interface EraseSecondFactorUseCase {

    void wipe(UserId user);
}
