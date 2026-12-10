package fr.vlegall.seal.identity.domain.port.out;

import fr.vlegall.seal.common.UserId;

/**
 * ACC-07, ADR 0055 (décision 9) : un contexte efface ce qu'il garde du compte supprimé, dans la transaction de la
 * suppression. Un adaptateur par contexte ({@code authentication}, {@code mfa}, {@code keys}, {@code friends}).
 */
public interface AccountErasurePort {

    void wipe(UserId user);
}
