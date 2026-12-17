package fr.vlegall.seal.identity.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.retention.DataRetention;
import fr.vlegall.seal.identity.application.port.in.PurgeExpiredEmailCodesUseCase;
import fr.vlegall.seal.identity.domain.port.out.EmailCodeRepository;
import java.time.Instant;
import org.springframework.transaction.annotation.Transactional;

/** DATA-06, ADR 0058 (décision 5) : supprime les lignes de {@code email_codes} expirées depuis plus de 24 heures. */
@ApplicationService
public class PurgeExpiredEmailCodesHandler implements PurgeExpiredEmailCodesUseCase {

    private final EmailCodeRepository repository;

    public PurgeExpiredEmailCodesHandler(EmailCodeRepository repository) {
        this.repository = repository;
    }

    @Override
    public String name() {
        return "email_codes";
    }

    @Override
    @Transactional
    public long purge(Instant now) {
        return repository.purgeExpiredBefore(now.minus(DataRetention.EXPIRED_CODES_GRACE));
    }
}
