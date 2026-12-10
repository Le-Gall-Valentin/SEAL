package fr.vlegall.seal.mfa.infrastructure.security;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.application.port.in.TotpStatusQuery;
import fr.vlegall.seal.security.session.SecondFactorRequirements;
import java.time.Instant;
import java.util.Optional;
import org.springframework.stereotype.Component;

/** Fournit à {@code security} l'état du TOTP, par le cas d'usage {@link TotpStatusQuery} (AUTH-24, ADR 0055). */
@Component
public class SecondFactorRequirementsProvider implements SecondFactorRequirements {

    private final TotpStatusQuery status;

    public SecondFactorRequirementsProvider(TotpStatusQuery status) {
        this.status = status;
    }

    @Override
    public Optional<Instant> totpEnabledAt(UserId user) {
        return status.totpEnabledAt(user);
    }
}
