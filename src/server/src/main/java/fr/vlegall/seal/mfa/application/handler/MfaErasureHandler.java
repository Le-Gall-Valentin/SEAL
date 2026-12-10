package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.EraseSecondFactorUseCase;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class MfaErasureHandler implements EraseSecondFactorUseCase {

    private final TotpFactorRepository factors;
    private final RecoveryCodeRepository recoveryCodes;

    public MfaErasureHandler(TotpFactorRepository factors, RecoveryCodeRepository recoveryCodes) {
        this.factors = factors;
        this.recoveryCodes = recoveryCodes;
    }

    @Override
    @Transactional
    public void wipe(UserId user) {
        factors.forget(user);
        recoveryCodes.forgetAll(user);
    }
}
