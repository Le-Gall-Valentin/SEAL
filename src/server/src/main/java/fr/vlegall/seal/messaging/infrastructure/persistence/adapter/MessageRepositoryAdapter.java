package fr.vlegall.seal.messaging.infrastructure.persistence.adapter;

import fr.vlegall.seal.messaging.domain.model.ActivityWindow;
import fr.vlegall.seal.messaging.domain.model.ConversationActivity;
import fr.vlegall.seal.messaging.domain.model.ConversationStats;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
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
            + " envelope::text AS envelope, envelope_hash, server_received_at, timestamp_token, timestamp_signature";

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
                row.getTimestamp("server_received_at").toInstant(),
                new MessageTimestamp(row.getBytes("timestamp_token"), row.getBytes("timestamp_signature")));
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

    @Override
    public Optional<Message> find(UUID messageId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM messages WHERE id = :id")
                .param("id", messageId)
                .query(MessageRepositoryAdapter::message)
                .optional();
    }

    /** MSG-25 : les unicités de la table départagent un rejeu, même concurrent, sans erreur qui annulerait tout. */
    @Override
    public boolean store(Message message) {
        return jdbc.sql("INSERT INTO messages (id, conversation_id, server_seq, sender_id, sender_seq,"
                                + " sender_cert_serial, envelope, envelope_hash, server_received_at, timestamp_token,"
                                + " timestamp_signature) VALUES (:id, :conversation, :serverSeq, :sender, :senderSeq,"
                                + " :serial, CAST(:envelope AS jsonb), :hash, :receivedAt, :token, :tokenSignature)"
                                + " ON CONFLICT DO NOTHING")
                        .param("id", message.messageId())
                        .param("conversation", message.conversationId())
                        .param("serverSeq", message.serverSeq())
                        .param("sender", message.senderId())
                        .param("senderSeq", message.senderSeq())
                        .param("serial", message.senderCertSerial())
                        .param("envelope", message.envelopeJson())
                        .param("hash", message.envelopeHash())
                        .param("receivedAt", Timestamp.from(message.serverReceivedAt()))
                        .param("token", message.timestamp().token())
                        .param("tokenSignature", message.timestamp().signature())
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
    public List<Message> oldestAfter(UUID conversationId, long low, long ceiling, int limit) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM messages WHERE conversation_id = :conversation"
                        + " AND server_seq > :low AND server_seq <= :ceiling ORDER BY server_seq LIMIT :limit")
                .param("conversation", conversationId)
                .param("low", low)
                .param("ceiling", ceiling)
                .param("limit", limit)
                .query(MessageRepositoryAdapter::message)
                .list();
    }

    /** CNV-04 : une requête pour toute la page de la liste, au lieu de trois par conversation. */
    @Override
    public Map<UUID, ConversationActivity> activity(UUID member, List<ActivityWindow> windows) {
        if (windows.isEmpty()) {
            return Map.of();
        }
        Map<UUID, ConversationActivity> activities = new HashMap<>();
        jdbc.sql("SELECT w.cid,"
                        + " (SELECT count(*) FROM messages u WHERE u.conversation_id = w.cid"
                        + " AND u.server_seq > w.unread_floor AND u.server_seq <= w.ceiling_seq"
                        + " AND u.sender_id <> :member) AS unread,"
                        + " (SELECT max(s.sender_seq) FROM messages s WHERE s.conversation_id = w.cid"
                        + " AND s.sender_id = :member) AS last_sender_seq, l.*"
                        + " FROM unnest(CAST(:ids AS uuid[]), CAST(:joined AS bigint[]), CAST(:floors AS bigint[]),"
                        + " CAST(:ceilings AS bigint[])) AS w(cid, joined_seq, unread_floor, ceiling_seq)"
                        + " LEFT JOIN LATERAL (SELECT " + COLUMNS + " FROM messages m WHERE m.conversation_id = w.cid"
                        + " AND m.server_seq > w.joined_seq AND m.server_seq <= w.ceiling_seq"
                        + " ORDER BY m.server_seq DESC LIMIT 1) l ON true")
                .param("member", member)
                .param(
                        "ids",
                        windows.stream().map(w -> w.conversationId().toString()).toArray(String[]::new))
                .param(
                        "joined",
                        windows.stream()
                                .mapToLong(ActivityWindow::joinedSeq)
                                .boxed()
                                .toArray(Long[]::new))
                .param(
                        "floors",
                        windows.stream()
                                .mapToLong(ActivityWindow::unreadFloor)
                                .boxed()
                                .toArray(Long[]::new))
                .param(
                        "ceilings",
                        windows.stream()
                                .mapToLong(ActivityWindow::ceilingSeq)
                                .boxed()
                                .toArray(Long[]::new))
                .query((row, number) -> {
                    Long lastSenderSeq = row.getObject("last_sender_seq", Long.class);
                    return activities.put(
                            row.getObject("cid", UUID.class),
                            new ConversationActivity(
                                    row.getLong("unread"),
                                    lastSenderSeq == null ? OptionalLong.empty() : OptionalLong.of(lastSenderSeq),
                                    row.getObject("id", UUID.class) == null
                                            ? Optional.empty()
                                            : Optional.of(message(row, number))));
                })
                .list();
        return activities;
    }

    @Override
    public Map<UUID, ConversationStats> stats(Collection<UUID> conversationIds, Instant since) {
        if (conversationIds.isEmpty()) {
            return Map.of(); // IN () n'existe pas en SQL
        }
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
