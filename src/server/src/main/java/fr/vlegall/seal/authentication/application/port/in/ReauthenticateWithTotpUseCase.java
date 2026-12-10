package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.common.UserId;

/** AUTH-55, ADR 0055 : ré-authentification d'une session complète par un code TOTP, jamais par un code de secours. */
public interface ReauthenticateWithTotpUseCase {

    /** @return vrai si le code TOTP est valide et son pas jamais accepté ; faux sans TOTP actif */
    boolean reauthenticate(UserId user, String code);
}
