package fr.vlegall.seal.messaging.infrastructure.persistence.adapter;

import fr.vlegall.seal.messaging.domain.model.ConversationStats;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** {@code messages} par {@link JdbcClient}, dans la transaction en cours (CDC 13). */
@Component
public class MessageRepositoryAdapter implements MessageRepository {

    private static final String COLUMNS = "id, conversation_id, server_seq, sender_id, sender_seq, sender_cert_serial,"
            + " envelope::text AS envelope, envelope_hash, server_received_at";

    private final JdbcClient jdbc;

    public MessageRepositoryAdapter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private static Message message(ResultSet row, int number) throws SQLException {
        return new Message(
                row.getObject("id", UUID.class),
                row.getObject("conversation_id", UUID.class),
                row.getLong("server_seq"),
                row.getObject("sender_id", UUID.class),
                row.getLong("sender_seq"),
                row.getBytes("sender_cert_serial"),
                row.getString("envelope"),
                row.getBytes("envelope_hash"),
                row.getTimestamp("server_received_at").toInstant());
    }

    @Override
    public OptionalLong lastSenderSeq(UUID conversationId, UUID sender) {
        Long last = jdbc.sql("SELECT max(sender_seq) FROM messages WHERE conversation_id = :conversation"
                        + " AND sender_id = :sender")
                .param("conversation", conversationId)
                .param("sender", sender)
                .query(Long.class)
                .optional()
                .orElse(null);
        return last == null ? OptionalLong.empty() : OptionalLong.of(last);
    }

    /** MSG-25 : les unicités de la table départagent un rejeu, même concurrent, sans erreur qui annulerait tout. */
    @Override
    public boolean insert(Message message) {
        return jdbc.sql("INSERT INTO messages (id, conversation_id, server_seq, sender_id, sender_seq,"
                                + " sender_cert_serial, envelope, envelope_hash, server_received_at)"
                                + " VALUES (:id, :conversation, :serverSeq, :sender, :senderSeq, :serial,"
                                + " CAST(:envelope AS jsonb), :hash, :receivedAt) ON CONFLICT DO NOTHING")
                        .param("id", message.messageId())
                        .param("conversation", message.conversationId())
                        .param("serverSeq", message.serverSeq())
                        .param("sender", message.senderId())
                        .param("senderSeq", message.senderSeq())
                        .param("serial", message.senderCertSerial())
                        .param("envelope", message.envelopeJson())
                        .param("hash", message.envelopeHash())
                        .param("receivedAt", Timestamp.from(message.serverReceivedAt()))
                        .update()
                == 1;
    }

    @Override
    public List<Message> newestBetween(UUID conversationId, long low, long high, int limit) {
        return jdbc.sql("SELECT * FROM (SELECT " + COLUMNS + " FROM messages WHERE conversation_id = :conversation"
                        + " AND server_seq > :low AND server_seq < :high ORDER BY server_seq DESC LIMIT :limit) page"
                        + " ORDER BY server_seq")
                .param("conversation", conversationId)
                .param("low", low)
                .param("high", high)
                .param("limit", limit)
                .query(MessageRepositoryAdapter::message)
                .list();
    }

    @Override
    public List<Message> oldestAfter(UUID conversationId, long low, int limit) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM messages WHERE conversation_id = :conversation"
                        + " AND server_seq > :low ORDER BY server_seq LIMIT :limit")
                .param("conversation", conversationId)
                .param("low", low)
                .param("limit", limit)
                .query(MessageRepositoryAdapter::message)
                .list();
    }

    @Override
    public long unreadCount(UUID conversationId, long floor, UUID member) {
        return jdbc.sql("SELECT count(*) FROM messages WHERE conversation_id = :conversation AND server_seq > :floor"
                        + " AND sender_id <> :member")
                .param("conversation", conversationId)
                .param("floor", floor)
                .param("member", member)
                .query(Long.class)
                .single();
    }

    @Override
    public Optional<Message> lastAfter(UUID conversationId, long floor) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM messages WHERE conversation_id = :conversation"
                        + " AND server_seq > :floor ORDER BY server_seq DESC LIMIT 1")
                .param("conversation", conversationId)
                .param("floor", floor)
                .query(MessageRepositoryAdapter::message)
                .optional();
    }

    @Override
    public Map<UUID, ConversationStats> stats(Collection<UUID> conversationIds, Instant since) {
        Map<UUID, ConversationStats> stats = new HashMap<>();
        jdbc.sql("SELECT conversation_id, max(server_received_at) AS last,"
                        + " count(*) FILTER (WHERE server_received_at >= :since) AS recent"
                        + " FROM messages WHERE conversation_id IN (:ids) GROUP BY conversation_id")
                .param("since", Timestamp.from(since))
                .param("ids", conversationIds)
                .query((row, number) -> stats.put(
                        row.getObject("conversation_id", UUID.class),
                        new ConversationStats(
                                Optional.of(row.getTimestamp("last").toInstant()), row.getInt("recent"))))
                .list();
        return stats;
    }
}
