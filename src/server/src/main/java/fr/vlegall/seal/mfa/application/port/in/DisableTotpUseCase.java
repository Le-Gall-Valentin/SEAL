package fr.vlegall.seal.mfa.application.port.in;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.TotpDeactivation;
import java.util.Optional;

/** AUTH-44 : désactive le TOTP, en mode sudo, par un code TOTP ou de secours. */
public interface DisableTotpUseCase {

    TotpDeactivation disable(UserId user, String code);

    /**
     * 15.2, ADR 0055 (décision 14) : lève {@code REAUTH_REQUIRED} hors sudo ; rend le refus sans TOTP actif, vide si
     * {@link #disable} vérifiera le code. Lu avant de prendre un essai de la limite TOTP.
     */
    Optional<TotpDeactivation> refusalWithoutCode(UserId user);
}
