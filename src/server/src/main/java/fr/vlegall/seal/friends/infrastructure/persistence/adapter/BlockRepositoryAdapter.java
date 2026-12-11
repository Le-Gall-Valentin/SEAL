package fr.vlegall.seal.friends.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.domain.model.Block;
import fr.vlegall.seal.friends.domain.model.UserPair;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code blocks} par {@link JdbcClient}. */
@Component
public class BlockRepositoryAdapter implements BlockRepository {

    private final JdbcClient jdbc;

    public BlockRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean blockedEitherWay(UserPair pair) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = :low AND blocked_id = :high)"
                        + " OR (blocker_id = :high AND blocked_id = :low))")
                .param("low", pair.low().value())
                .param("high", pair.high().value())
                .query(Boolean.class)
                .single();
    }

    @Override
    public boolean block(UserId blocker, UserId blocked, Instant at) {
        return jdbc.sql("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (:blocker, :blocked, :at)"
                                + " ON CONFLICT DO NOTHING")
                        .param("blocker", blocker.value())
                        .param("blocked", blocked.value())
                        .param("at", Timestamp.from(at))
                        .update()
                == 1;
    }

    @Override
    public void unblock(UserId blocker, UserId blocked) {
        jdbc.sql("DELETE FROM blocks WHERE blocker_id = :blocker AND blocked_id = :blocked")
                .param("blocker", blocker.value())
                .param("blocked", blocked.value())
                .update();
    }

    @Override
    public List<Block> blockedBy(UserId blocker) {
        return jdbc.sql("SELECT blocked_id, created_at FROM blocks WHERE blocker_id = :blocker"
                        + " ORDER BY created_at DESC, blocked_id")
                .param("blocker", blocker.value())
                .query((row, n) -> new Block(
                        new UserId(row.getObject("blocked_id", UUID.class)),
                        row.getTimestamp("created_at").toInstant()))
                .list();
    }

    @Override
    public void forgetAllOf(UserId user) {
        jdbc.sql("DELETE FROM blocks WHERE blocker_id = :user OR blocked_id = :user")
                .param("user", user.value())
                .update();
    }
}
