package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.PurgeExpiredResetTokensUseCase;
import fr.vlegall.seal.authentication.domain.port.out.PasswordResetTokenRepository;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.retention.DataRetention;
import java.time.Instant;
import org.springframework.transaction.annotation.Transactional;

/** DATA-06, ADR 0058 (décision 5) : supprime les lignes de {@code password_reset_tokens} expirées depuis plus de 24 heures. */
@ApplicationService
public class PurgeExpiredResetTokensHandler implements PurgeExpiredResetTokensUseCase {

    private final PasswordResetTokenRepository repository;

    public PurgeExpiredResetTokensHandler(PasswordResetTokenRepository repository) {
        this.repository = repository;
    }

    @Override
    public String name() {
        return "password_reset_tokens";
    }

    @Override
    @Transactional
    public long purge(Instant now) {
        return repository.purgeExpiredBefore(now.minus(DataRetention.EXPIRED_CODES_GRACE));
    }
}
