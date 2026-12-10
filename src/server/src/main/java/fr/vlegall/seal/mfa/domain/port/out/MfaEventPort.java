package fr.vlegall.seal.mfa.domain.port.out;

import fr.vlegall.seal.common.UserId;

/**
 * SEC-20 : changements du TOTP et seconds facteurs refusés à la connexion, journalisés dans la transaction du cas
 * d'usage ; jamais de secret ni de code (SEC-21).
 */
public interface MfaEventPort {

    void totpEnabled(UserId user);

    void totpDisabled(UserId user);

    void recoveryCodesRegenerated(UserId user);

    /**
     * SEC-20 : un code TOTP ou de secours refusé (connexion, {@code reauth}, désactivation) est une connexion échouée
     * (ADR 0055, décision 14).
     */
    void secondFactorFailed(UserId user);
}
