package fr.vlegall.seal.conversations.infrastructure.persistence.adapter;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.domain.model.GroupOp;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** GRP-10, GRP-11 : {@code group_ops}, dont la clé {@code (conversation_id, seq)} sérialise les opérations. */
@Repository
public class GroupOpRepositoryAdapter implements GroupOpRepository {

    private final JdbcClient jdbc;

    public GroupOpRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Chaque ligne se relit par {@link GroupOp#decode} : une forme non canonique en base est une erreur. */
    @Override
    public List<SignedGroupOp> chain(ConversationId id) {
        return jdbc.sql("SELECT op_bytes, signature FROM group_ops WHERE conversation_id = ? ORDER BY seq")
                .param(id.value())
                .query((rs, row) -> new SignedGroupOp(GroupOp.decode(rs.getBytes(1)), rs.getBytes(2)))
                .list();
    }

    /**
     * Le dernier départ du lecteur dans chaque groupe, sauf si une arrivée le suit ; puis les opérations jusqu'à lui.
     */
    private static final String UP_TO_DEPARTURE = """
            WITH departures AS (
              SELECT conversation_id, max(seq) AS departure FROM group_ops
              WHERE conversation_id IN (:ids)
                AND ((op_type = 'LEAVE' AND actor_id = :reader) OR (op_type = 'REMOVE' AND :reader = ANY(targets)))
              GROUP BY conversation_id
            ), readable AS (
              SELECT d.conversation_id, d.departure FROM departures d
              WHERE NOT EXISTS (
                SELECT 1 FROM group_ops later
                WHERE later.conversation_id = d.conversation_id AND later.seq > d.departure
                  AND later.op_type IN ('CREATE', 'ADD') AND :reader = ANY(later.targets))
            )
            SELECT o.conversation_id, o.op_bytes, o.signature FROM group_ops o
            JOIN readable r ON r.conversation_id = o.conversation_id AND o.seq <= r.departure
            ORDER BY o.conversation_id, o.seq
            """;

    @Override
    public Map<ConversationId, List<SignedGroupOp>> chainsUpToDeparture(UserId reader, Collection<ConversationId> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<ConversationId, List<SignedGroupOp>> chains = new LinkedHashMap<>();
        jdbc.sql(UP_TO_DEPARTURE)
                .param("ids", ids.stream().map(ConversationId::value).toList())
                .param("reader", reader.value())
                .query(rs -> {
                    chains.computeIfAbsent(
                                    new ConversationId(rs.getObject(1, UUID.class)), ignored -> new ArrayList<>())
                            .add(new SignedGroupOp(GroupOp.decode(rs.getBytes(2)), rs.getBytes(3)));
                });
        return chains;
    }

    @Override
    public List<ConversationId> actedIn(UserId actor, UserId reader) {
        return jdbc.sql("SELECT DISTINCT o.conversation_id FROM group_ops o JOIN conversation_members m"
                        + " ON m.conversation_id = o.conversation_id WHERE o.actor_id = ? AND m.user_id = ?")
                .param(actor.value())
                .param(reader.value())
                .query((rs, row) -> new ConversationId(rs.getObject(1, UUID.class)))
                .list();
    }

    @Override
    public boolean keep(SignedGroupOp signed) {
        GroupOp op = signed.op();
        // ADR 0057 (décision 11) : type et cibles en colonnes, pour borner la lecture d'un groupe quitté.
        return jdbc.sql("INSERT INTO group_ops (conversation_id, seq, op_bytes, op_hash, signature, actor_id,"
                                + " op_type, targets) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                                + " ON CONFLICT (conversation_id, seq) DO NOTHING")
                        .param(op.conversationId().value())
                        .param(op.seq())
                        .param(op.encode())
                        .param(op.hash())
                        .param(signed.signature())
                        .param(op.actor().value())
                        .param(op.type().name())
                        .param(op.targets().stream().map(UserId::value).toArray(UUID[]::new))
                        .update()
                == 1;
    }
}
