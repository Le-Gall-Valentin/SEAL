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

    @Override
    public Map<ConversationId, List<SignedGroupOp>> chains(Collection<ConversationId> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<ConversationId, List<SignedGroupOp>> chains = new LinkedHashMap<>();
        jdbc.sql("SELECT conversation_id, op_bytes, signature FROM group_ops WHERE conversation_id IN (:ids)"
                        + " ORDER BY conversation_id, seq")
                .param("ids", ids.stream().map(ConversationId::value).toList())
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
        return jdbc.sql("INSERT INTO group_ops (conversation_id, seq, op_bytes, op_hash, signature, actor_id)"
                                + " VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (conversation_id, seq) DO NOTHING")
                        .param(op.conversationId().value())
                        .param(op.seq())
                        .param(op.encode())
                        .param(op.hash())
                        .param(signed.signature())
                        .param(op.actor().value())
                        .update()
                == 1;
    }
}
