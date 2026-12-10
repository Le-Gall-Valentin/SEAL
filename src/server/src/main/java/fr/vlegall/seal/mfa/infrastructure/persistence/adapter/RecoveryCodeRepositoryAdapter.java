package fr.vlegall.seal.mfa.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.port.out.RecoveryCodeRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code recovery_codes} par {@link JdbcClient}, dans la transaction du handler (AUTH-43). */
@Component
public class RecoveryCodeRepositoryAdapter implements RecoveryCodeRepository {

    private final JdbcClient jdbc;

    public RecoveryCodeRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void renew(UserId user, List<byte[]> hashes) {
        forgetAll(user);
        for (byte[] hash : hashes) {
            jdbc.sql("INSERT INTO recovery_codes (user_id, code_hash) VALUES (:user, :hash)")
                    .param("user", user.value())
                    .param("hash", hash)
                    .update();
        }
    }

    /** Seule la première de deux consommations concurrentes du même code passe. */
    @Override
    public boolean consume(UserId user, byte[] hash, Instant now) {
        return jdbc.sql("UPDATE recovery_codes SET used_at = :now"
                                + " WHERE user_id = :user AND code_hash = :hash AND used_at IS NULL")
                        .param("now", Timestamp.from(now))
                        .param("user", user.value())
                        .param("hash", hash)
                        .update()
                == 1;
    }

    @Override
    public int unused(UserId user) {
        return jdbc.sql("SELECT count(*) FROM recovery_codes WHERE user_id = :user AND used_at IS NULL")
                .param("user", user.value())
                .query(Integer.class)
                .single();
    }

    @Override
    public void forgetAll(UserId user) {
        jdbc.sql("DELETE FROM recovery_codes WHERE user_id = :user")
                .param("user", user.value())
                .update();
    }
}
