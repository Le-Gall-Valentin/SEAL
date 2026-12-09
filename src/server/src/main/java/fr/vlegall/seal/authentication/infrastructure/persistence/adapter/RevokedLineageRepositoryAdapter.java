package fr.vlegall.seal.authentication.infrastructure.persistence.adapter;

import fr.vlegall.seal.authentication.domain.port.out.RevokedLineageRepository;
import fr.vlegall.seal.common.UserId;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code revoked_session_lineages} par {@link JdbcClient}, dans la transaction du handler. */
@Component
public class RevokedLineageRepositoryAdapter implements RevokedLineageRepository {

    private final JdbcClient jdbc;

    public RevokedLineageRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** La lignée et le compte ensemble : une lignée inscrite sous un autre compte ne compte pas. */
    @Override
    public boolean contains(UserId user, UUID lineage) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM revoked_session_lineages"
                        + " WHERE lineage_id = :lineage AND user_id = :user)")
                .param("lineage", lineage)
                .param("user", user.value())
                .query(Boolean.class)
                .single();
    }

    @Override
    public void save(UserId user, Set<UUID> lineages, Instant now) {
        for (UUID lineage : lineages) {
            jdbc.sql("INSERT INTO revoked_session_lineages (lineage_id, user_id, revoked_at)"
                            + " VALUES (:lineage, :user, :now) ON CONFLICT (lineage_id) DO NOTHING")
                    .param("lineage", lineage)
                    .param("user", user.value())
                    .param("now", Timestamp.from(now))
                    .update();
        }
    }

    @Override
    public void purgeBefore(Instant limit) {
        jdbc.sql("DELETE FROM revoked_session_lineages WHERE revoked_at < :limit")
                .param("limit", Timestamp.from(limit))
                .update();
    }
}
