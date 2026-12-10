package fr.vlegall.seal.authentication.infrastructure.security;

import fr.vlegall.seal.authentication.application.port.in.SessionLineagesUseCase;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.security.session.RevokedLineages;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Fournit à {@code security} les lignées révoquées, par le cas d'usage {@link SessionLineagesUseCase} (ADR 0055). */
@Component
public class RevokedLineagesProvider implements RevokedLineages {

    private final SessionLineagesUseCase lineages;

    public RevokedLineagesProvider(SessionLineagesUseCase lineages) {
        this.lineages = lineages;
    }

    @Override
    public boolean isRevoked(UserId user, UUID lineage) {
        return lineages.isRevoked(user, lineage);
    }

    @Override
    public void revoke(UserId user, Set<UUID> revoked) {
        lineages.revoke(user, revoked);
    }
}
