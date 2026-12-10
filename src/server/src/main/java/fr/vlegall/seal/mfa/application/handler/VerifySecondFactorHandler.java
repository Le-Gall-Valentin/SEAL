package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.VerifySecondFactorUseCase;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class VerifySecondFactorHandler implements VerifySecondFactorUseCase {

    private final TotpFactorRepository factors;
    private final SecondFactorCheck check;
    private final MfaEventPort events;

    public VerifySecondFactorHandler(TotpFactorRepository factors, SecondFactorCheck check, MfaEventPort events) {
        this.factors = factors;
        this.check = check;
        this.events = events;
    }

    /**
     * AUTH-24 : sans TOTP actif, faux, sans prendre d'essai ; sinon {@link SecondFactorCheck}. Un code refusé est une
     * connexion échouée au journal (SEC-20), écrite avec la transaction, qui n'est pas annulée.
     */
    @Override
    @Transactional
    public boolean verify(UserId user, String code) {
        boolean accepted = factors.lock(user)
                .filter(StoredTotp::enabled)
                .map(factor -> check.accepts(user, factor, code))
                .orElse(false);
        if (!accepted) {
            events.secondFactorFailed(user);
        }
        return accepted;
    }

    /**
     * AUTH-55 : {@code reauth} par un code TOTP, jamais par un code de secours (ADR 0055). Un code refusé est journalisé
     * comme à la connexion (SEC-20, ADR 0055 décision 14).
     */
    @Override
    @Transactional
    public boolean verifyTotp(UserId user, String code) {
        boolean accepted = factors.lock(user)
                .filter(StoredTotp::enabled)
                .map(factor -> check.acceptsTotp(user, factor, code))
                .orElse(false);
        if (!accepted) {
            events.secondFactorFailed(user);
        }
        return accepted;
    }
}
