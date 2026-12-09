package fr.vlegall.seal.mfa.domain.port.out;

import fr.vlegall.seal.common.UserId;

/** SEC-20 : changements du TOTP, journalisés dans la transaction du changement ; jamais de secret ni de code. */
public interface MfaEventPort {

    void totpEnabled(UserId user);

    void totpDisabled(UserId user);

    void recoveryCodesRegenerated(UserId user);
}
