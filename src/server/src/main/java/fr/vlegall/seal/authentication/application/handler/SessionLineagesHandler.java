package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.SessionLineagesUseCase;
import fr.vlegall.seal.authentication.domain.port.out.RevokedLineageRepository;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.SealProperties;
import fr.vlegall.seal.common.UserId;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

@ApplicationService
public class SessionLineagesHandler implements SessionLineagesUseCase {

    private final RevokedLineageRepository lineages;
    private final Clock clock;
    private final Duration absoluteTimeout;

    public SessionLineagesHandler(RevokedLineageRepository lineages, Clock clock, SealProperties properties) {
        this.lineages = lineages;
        this.clock = clock;
        this.absoluteTimeout = properties.session().absoluteTimeout();
    }

    @Override
    @Transactional(readOnly = true)
    public boolean isRevoked(UserId user, UUID lineage) {
        return lineages.contains(user, lineage);
    }

    /** La table est purgée à chaque inscription des lignées de plus de 12 heures (AUTH-52) : elle reste bornée. */
    @Override
    @Transactional
    public void revoke(UserId user, Set<UUID> revoked) {
        Instant now = clock.instant();
        lineages.purgeBefore(now.minus(absoluteTimeout));
        lineages.save(user, revoked, now);
    }
}
