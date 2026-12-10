package fr.vlegall.seal.keys.application.port.in;

import fr.vlegall.seal.common.UserId;

/**
 * ACC-07, ADR 0055 (décision 9) : efface les sous-clés, le coffre et les défis du compte supprimé, et fait révoquer son
 * certificat, dans la transaction de l'appelant ({@code identity}).
 */
public interface EraseKeysUseCase {

    void wipe(UserId user);
}
