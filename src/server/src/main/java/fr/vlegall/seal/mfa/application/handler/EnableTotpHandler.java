package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Totp;
import fr.vlegall.seal.mfa.application.port.in.EnableTotpUseCase;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.model.TotpActivation;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.mfa.domain.port.out.SecretSealer;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.time.Clock;
import java.util.Optional;
import java.util.OptionalLong;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class EnableTotpHandler implements EnableTotpUseCase {

    private final TotpFactorRepository factors;
    private final SecretSealer sealer;
    private final RecoveryCodeIssuer issuer;
    private final MfaEventPort events;
    private final Clock clock;

    public EnableTotpHandler(
            TotpFactorRepository factors,
            SecretSealer sealer,
            RecoveryCodeIssuer issuer,
            MfaEventPort events,
            Clock clock) {
        this.factors = factors;
        this.sealer = sealer;
        this.issuer = issuer;
        this.events = events;
        this.clock = clock;
    }

    /**
     * AUTH-44 : le secret en attente devient actif sur un code valide, dont le pas devient le dernier accepté (AUTH-42).
     * Suit le {@code setup} fait en mode sudo (ADR 0055, décision 13). Les 10 codes de secours sont tirés dans la même
     * transaction (AUTH-43) ; SEC-20 : l'activation est journalisée.
     */
    @Override
    @Transactional
    public TotpActivation enable(UserId user, String code) {
        Optional<StoredTotp> factor = factors.lock(user);
        if (factor.isEmpty()) {
            return new TotpActivation.NoPendingSecret();
        }
        if (factor.get().enabled()) {
            return new TotpActivation.AlreadyEnabled();
        }
        byte[] sealed = factor.get().sealedSecret();
        OptionalLong step = sealer.open(user, sealed)
                .map(secret -> Totp.matchingStep(secret, code, clock.instant()))
                .orElse(OptionalLong.empty());
        if (step.isEmpty() || !factors.enable(user, sealed, step.getAsLong(), clock.instant())) {
            return new TotpActivation.InvalidCode();
        }
        TotpActivation.Enabled enabled = new TotpActivation.Enabled(issuer.issue(user));
        events.totpEnabled(user);
        return enabled;
    }
}
