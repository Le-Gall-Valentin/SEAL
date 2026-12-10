package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.TotpStatusQuery;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.time.Instant;
import java.util.Optional;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class TotpStatusHandler implements TotpStatusQuery {

    private final TotpFactorRepository factors;
    private final RecoveryCodeRepository recoveryCodes;

    public TotpStatusHandler(TotpFactorRepository factors, RecoveryCodeRepository recoveryCodes) {
        this.factors = factors;
        this.recoveryCodes = recoveryCodes;
    }

    /** Un secret en attente ne compte pas : seule l'activation confirmée exige le second facteur (AUTH-44). */
    @Override
    @Transactional(readOnly = true)
    public Optional<Instant> totpEnabledAt(UserId user) {
        return factors.enabledAt(user);
    }

    /** Sans TOTP actif, d'éventuels codes restés en base ne comptent pas. */
    @Override
    @Transactional(readOnly = true)
    public int recoveryCodesLeft(UserId user) {
        return factors.enabledAt(user).isPresent() ? recoveryCodes.unused(user) : 0;
    }
}
