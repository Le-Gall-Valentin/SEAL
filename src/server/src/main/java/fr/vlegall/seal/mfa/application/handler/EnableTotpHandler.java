package fr.vlegall.seal.mfa.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.SealProperties;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.crypto.Totp;
import fr.vlegall.seal.mfa.application.port.in.EnableTotpUseCase;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.model.TotpActivation;
import fr.vlegall.seal.mfa.domain.port.out.MfaEventPort;
import fr.vlegall.seal.mfa.domain.port.out.SecretSealer;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.time.Clock;
import java.time.Duration;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class EnableTotpHandler implements EnableTotpUseCase {

    private final TotpFactorRepository factors;
    private final SecretSealer sealer;
    private final RecoveryCodeIssuer issuer;
    private final MfaEventPort events;
    private final Clock clock;
    private final Duration pendingLifetime;

    public EnableTotpHandler(
            TotpFactorRepository factors,
            SecretSealer sealer,
            RecoveryCodeIssuer issuer,
            MfaEventPort events,
            Clock clock,
            SealProperties properties) {
        this.factors = factors;
        this.sealer = sealer;
        this.issuer = issuer;
        this.events = events;
        this.clock = clock;
        // ADR 0055, décision 14 : un secret en attente vit autant que le mode sudo qui l'a demandé.
        this.pendingLifetime = properties.session().sudoWindow();
    }

    /**
     * AUTH-44 : le secret en attente devient actif sur un code valide, dont le pas devient le dernier accepté (AUTH-42).
     * Suit le {@code setup} fait en mode sudo, depuis la même session et dans les 10 minutes (ADR 0055, décisions 13 et
     * 14) : sinon, une autre session gagnerait par ce secret un facteur neuf, donc le mode sudo. Les 10 codes de secours sont tirés dans la même
     * transaction (AUTH-43) ; SEC-20 : l'activation est journalisée.
     */
    @Override
    @Transactional
    public TotpActivation enable(UserId user, UUID lineage, String code) {
        Optional<StoredTotp> factor = factors.lock(user);
        Optional<TotpActivation> refusal = refusalWithoutCode(factor, lineage);
        if (refusal.isPresent()) {
            return refusal.get();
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

    @Override
    @Transactional
    public Optional<TotpActivation> refusalWithoutCode(UserId user, UUID lineage) {
        return refusalWithoutCode(factors.lock(user), lineage);
    }

    private Optional<TotpActivation> refusalWithoutCode(Optional<StoredTotp> factor, UUID lineage) {
        if (factor.isPresent() && factor.get().enabled()) {
            return Optional.of(new TotpActivation.AlreadyEnabled());
        }
        if (factor.isEmpty() || !factor.get().activatableBy(lineage, clock.instant(), pendingLifetime)) {
            return Optional.of(new TotpActivation.NoPendingSecret());
        }
        return Optional.empty();
    }
}
