package fr.vlegall.seal.mfa.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.mfa.domain.model.StoredTotp;
import fr.vlegall.seal.mfa.domain.port.out.TotpFactorRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code totp_factors} par {@link JdbcClient}, dans la transaction du handler. */
@Component
public class TotpFactorRepositoryAdapter implements TotpFactorRepository {

    private final JdbcClient jdbc;

    public TotpFactorRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<StoredTotp> lock(UserId user) {
        return jdbc.sql("SELECT secret_enc, enabled_at IS NOT NULL AS enabled, pending_lineage, pending_at"
                        + " FROM totp_factors WHERE user_id = :user FOR UPDATE")
                .param("user", user.value())
                .query((row, number) -> {
                    Timestamp pendingAt = row.getTimestamp("pending_at");
                    return new StoredTotp(
                            row.getBytes("secret_enc"),
                            row.getBoolean("enabled"),
                            row.getObject("pending_lineage", UUID.class),
                            pendingAt == null ? null : pendingAt.toInstant());
                })
                .optional();
    }

    @Override
    public Optional<Instant> enabledAt(UserId user) {
        return jdbc.sql("SELECT enabled_at FROM totp_factors WHERE user_id = :user AND enabled_at IS NOT NULL")
                .param("user", user.value())
                .query((row, number) -> row.getTimestamp("enabled_at").toInstant())
                .optional();
    }

    /** Un secret actif n'est jamais remplacé : la clause {@code WHERE} de la mise à jour l'écarte. */
    @Override
    public boolean savePending(UserId user, byte[] sealedSecret, UUID lineage, Instant now) {
        return jdbc.sql("INSERT INTO totp_factors (user_id, secret_enc, pending_lineage, pending_at)"
                                + " VALUES (:user, :secret, :lineage, :now)"
                                + " ON CONFLICT (user_id) DO UPDATE SET secret_enc = EXCLUDED.secret_enc, last_step = NULL,"
                                + " pending_lineage = EXCLUDED.pending_lineage, pending_at = EXCLUDED.pending_at"
                                + " WHERE totp_factors.enabled_at IS NULL")
                        .param("user", user.value())
                        .param("secret", sealedSecret)
                        .param("lineage", lineage)
                        .param("now", Timestamp.from(now))
                        .update()
                == 1;
    }

    @Override
    public boolean enable(UserId user, byte[] sealedSecret, long step, Instant now) {
        return jdbc.sql("UPDATE totp_factors SET enabled_at = :now, last_step = :step, pending_lineage = NULL,"
                                + " pending_at = NULL"
                                + " WHERE user_id = :user AND enabled_at IS NULL AND secret_enc = :secret")
                        .param("now", Timestamp.from(now))
                        .param("step", step)
                        .param("user", user.value())
                        .param("secret", sealedSecret)
                        .update()
                == 1;
    }

    /** AUTH-42 : seule la première de deux écritures concurrentes du même pas passe. */
    @Override
    public boolean acceptStep(UserId user, long step) {
        return jdbc.sql("UPDATE totp_factors SET last_step = :step WHERE user_id = :user AND enabled_at IS NOT NULL"
                                + " AND (last_step IS NULL OR last_step < :step)")
                        .param("step", step)
                        .param("user", user.value())
                        .update()
                == 1;
    }

    @Override
    public void forget(UserId user) {
        jdbc.sql("DELETE FROM totp_factors WHERE user_id = :user")
                .param("user", user.value())
                .update();
    }
}
