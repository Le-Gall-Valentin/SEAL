package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.RegenerateRecoveryCodesUseCase;
import fr.vlegall.seal.mfa.domain.model.RecoveryCodesRenewal;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.mfa.domain.port.out.SudoModePort;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class RegenerateRecoveryCodesHandler implements RegenerateRecoveryCodesUseCase {

    private final SudoModePort sudo;
    private final TotpFactorRepository factors;
    private final RecoveryCodeIssuer issuer;
    private final MfaEventPort events;

    public RegenerateRecoveryCodesHandler(
            SudoModePort sudo, TotpFactorRepository factors, RecoveryCodeIssuer issuer, MfaEventPort events) {
        this.sudo = sudo;
        this.factors = factors;
        this.issuer = issuer;
        this.events = events;
    }

    /** AUTH-43, AUTH-55 : en mode sudo, avec un TOTP actif, verrouillé : deux régénérations concurrentes se suivent. */
    @Override
    @Transactional
    public RecoveryCodesRenewal regenerate(UserId user) {
        sudo.require();
        if (factors.lock(user).filter(StoredTotp::enabled).isEmpty()) {
            return new RecoveryCodesRenewal.NotEnabled();
        }
        RecoveryCodesRenewal.Regenerated regenerated = new RecoveryCodesRenewal.Regenerated(issuer.issue(user));
        events.recoveryCodesRegenerated(user);
        return regenerated;
    }
}
