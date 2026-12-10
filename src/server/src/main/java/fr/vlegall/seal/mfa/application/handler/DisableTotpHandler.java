package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.DisableTotpUseCase;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.model.TotpDeactivation;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import fr.vlegall.seal.mfa.domain.port.out.SudoModePort;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class DisableTotpHandler implements DisableTotpUseCase {

    private final SudoModePort sudo;
    private final TotpFactorRepository factors;
    private final RecoveryCodeRepository recoveryCodes;
    private final SecondFactorCheck check;
    private final MfaEventPort events;

    public DisableTotpHandler(
            SudoModePort sudo,
            TotpFactorRepository factors,
            RecoveryCodeRepository recoveryCodes,
            SecondFactorCheck check,
            MfaEventPort events) {
        this.sudo = sudo;
        this.factors = factors;
        this.recoveryCodes = recoveryCodes;
        this.check = check;
        this.events = events;
    }

    /**
     * AUTH-44 : en mode sudo d'abord (SEC-03), puis un code TOTP ou de secours ; le secret et les codes de secours sont
     * effacés, et SEC-20 journalise la désactivation, dans la même transaction.
     */
    @Override
    @Transactional
    public TotpDeactivation disable(UserId user, String code) {
        sudo.require();
        Optional<StoredTotp> factor = factors.lock(user).filter(StoredTotp::enabled);
        if (factor.isEmpty()) {
            return new TotpDeactivation.NotEnabled();
        }
        if (!check.accepts(user, factor.get(), code)) {
            // SEC-20, ADR 0055 (décision 14) : un code refusé est journalisé, dans la transaction qui n'est pas
            // annulée.
            events.secondFactorFailed(user);
            return new TotpDeactivation.InvalidCode();
        }
        factors.forget(user);
        recoveryCodes.forgetAll(user);
        events.totpDisabled(user);
        return new TotpDeactivation.Disabled();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<TotpDeactivation> refusalWithoutCode(UserId user) {
        sudo.require();
        return factors.enabledAt(user).isPresent() ? Optional.empty() : Optional.of(new TotpDeactivation.NotEnabled());
    }
}
