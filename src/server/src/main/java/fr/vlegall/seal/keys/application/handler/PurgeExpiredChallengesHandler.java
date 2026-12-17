package fr.vlegall.seal.keys.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.retention.DataRetention;
import fr.vlegall.seal.keys.application.port.in.PurgeExpiredChallengesUseCase;
import fr.vlegall.seal.keys.domain.port.out.ChallengeRepository;
import java.time.Instant;
import org.springframework.transaction.annotation.Transactional;

/** DATA-06, ADR 0058 (décision 5) : supprime les lignes de {@code key_challenges} expirées depuis plus de 24 heures. */
@ApplicationService
public class PurgeExpiredChallengesHandler implements PurgeExpiredChallengesUseCase {

    private final ChallengeRepository repository;

    public PurgeExpiredChallengesHandler(ChallengeRepository repository) {
        this.repository = repository;
    }

    @Override
    public String name() {
        return "key_challenges";
    }

    @Override
    @Transactional
    public long purge(Instant now) {
        return repository.purgeExpiredBefore(now.minus(DataRetention.EXPIRED_CODES_GRACE));
    }
}
