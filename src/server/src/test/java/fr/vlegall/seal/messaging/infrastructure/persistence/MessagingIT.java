package fr.vlegall.seal.messaging.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.messaging.application.port.in.ConversationActivityQuery;
import fr.vlegall.seal.messaging.application.port.in.ConversationStatsQuery;
import fr.vlegall.seal.messaging.application.port.in.InteractionCount;
import fr.vlegall.seal.messaging.application.port.in.MessageActivity;
import fr.vlegall.seal.messaging.application.port.in.MessageHistoryQuery;
import fr.vlegall.seal.messaging.application.port.in.MessagePage;
import fr.vlegall.seal.messaging.application.port.in.ReadWindow;
import fr.vlegall.seal.messaging.application.port.in.StoredMessage;
import fr.vlegall.seal.messaging.domain.model.Message;
import fr.vlegall.seal.messaging.domain.model.MessageTimestamp;
import fr.vlegall.seal.messaging.domain.port.out.MessageRepository;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestRelations;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/** CNV-04, CNV-05, FRD-10, MSG-25 : table messages et lectures du contexte messaging, sur PostgreSQL. */
@SealIntegrationTest
class MessagingIT {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Instant NOW = Instant.parse("2026-11-27T12:00:00Z");

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private MessageRepository messages;

    @Autowired
    private MessageHistoryQuery history;

    @Autowired
    private ConversationActivityQuery activity;

    @Autowired
    private ConversationStatsQuery stats;

    private UUID alice;
    private UUID bob;
    private byte[] aliceSerial;
    private byte[] bobSerial;
    private UUID group;

    private record Window(UUID conversationId, long joinedSeq, long lastReadSeq, long ceilingSeq)
            implements ReadWindow {}

    private byte[] certificate(UUID user) {
        byte[] serial = new byte[16];
        RANDOM.nextBytes(serial);
        jdbc.sql("INSERT INTO identity_certificates (serial, user_id, ik_public, not_before, not_after, cert_bytes,"
                        + " signature) VALUES (?, ?, ?, now(), now() + interval '1 day', ?, ?)")
                .param(serial)
                .param(user)
                .param(new byte[32])
                .param(new byte[1])
                .param(new byte[64])
                .update();
        return serial;
    }

    @BeforeEach
    void setUp() {
        alice = TestRelations.activeUser(jdbc);
        bob = TestRelations.activeUser(jdbc);
        aliceSerial = certificate(alice);
        bobSerial = certificate(bob);
        group = TestRelations.group(jdbc, alice, bob);
    }

    private Message message(UUID conversation, long serverSeq, UUID sender, long senderSeq, Instant at) {
        return new Message(
                UUID.randomUUID(),
                conversation,
                serverSeq,
                sender,
                senderSeq,
                sender.equals(alice) ? aliceSerial : bobSerial,
                "{\"n\": " + serverSeq + "}",
                new byte[32],
                at,
                new MessageTimestamp(new byte[] {(byte) serverSeq}, new byte[64]));
    }

    /** Messages 1 à {@code count}, alternés : Alice aux impairs, Bob aux pairs. */
    private void conversationOf(int count) {
        for (int seq = 1; seq <= count; seq++) {
            UUID sender = seq % 2 == 1 ? alice : bob;
            assertThat(messages.store(message(group, seq, sender, seq, NOW.plusSeconds(seq))))
                    .isTrue();
        }
    }

    private static List<Long> seqs(MessagePage page) {
        return page.items().stream().map(StoredMessage::serverSeq).toList();
    }

    @Test
    @DisplayName("NR-03 : un message est stocké et relu avec son jeton et sa signature")
    void nr03TokenIsStoredAndReadBack() {
        Message stored = message(group, 1, alice, 1, NOW);
        assertThat(messages.store(stored)).isTrue();

        Message read = messages.oldestAfter(group, 0, Long.MAX_VALUE, 1).getFirst();

        assertThat(read.timestamp()).isEqualTo(stored.timestamp());
        assertThat(history.latest(group, 0, Long.MAX_VALUE, 1)
                        .items()
                        .getFirst()
                        .timestampSignature())
                .isEqualTo(stored.timestamp().signature());
    }

    @Test
    @DisplayName("NR-03, ADR 0049 (décision 5) : la base refuse un message sans jeton ou sans signature du jeton")
    void nr03DatabaseRefusesAMessageWithoutToken() {
        assertThat(messages.store(message(group, 1, alice, 1, NOW))).isTrue();

        assertThatThrownBy(() -> jdbc.sql("UPDATE messages SET timestamp_token = NULL WHERE conversation_id = ?")
                        .param(group)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE messages SET timestamp_signature = NULL WHERE conversation_id = ?")
                        .param(group)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName(
            "MSG-25, ADR 0046 (point 3) : un messageId ou un senderSeq déjà stockés ne s'insèrent pas, sans erreur")
    void msg25DuplicatesAreNotInserted() {
        Message first = message(group, 1, alice, 1, NOW);
        assertThat(messages.store(first)).isTrue();

        assertThat(messages.store(new Message(
                        first.messageId(),
                        group,
                        2,
                        alice,
                        2,
                        aliceSerial,
                        "{}",
                        new byte[32],
                        NOW,
                        new MessageTimestamp(new byte[] {2}, new byte[64]))))
                .as("messageId rejoué")
                .isFalse();
        assertThat(messages.store(message(group, 2, alice, 1, NOW)))
                .as("senderSeq rejoué")
                .isFalse();
        assertThat(messages.lastSenderSeq(group, alice)).hasValue(1);
        assertThat(messages.lastSenderSeq(group, bob)).isEmpty();
    }

    @Test
    @DisplayName(
            "CNV-05 : historique croissant, bornes exclues, curseur suivant, et rien avant l'arrivée du lecteur (GRP-05)")
    void cnv05HistoryPages() {
        conversationOf(7);

        MessagePage latest = history.latest(group, 0, Long.MAX_VALUE, 3);
        assertThat(seqs(latest)).containsExactly(5L, 6L, 7L);
        assertThat(latest.next()).hasValue(5);
        assertThat(history.latest(group, 0, Long.MAX_VALUE, 3)
                        .items()
                        .getFirst()
                        .envelopeJson())
                .contains("\"n\"");

        MessagePage older = history.before(group, 0, Long.MAX_VALUE, 5, 3);
        assertThat(seqs(older)).containsExactly(2L, 3L, 4L);
        assertThat(older.next()).hasValue(2);
        MessagePage oldest = history.before(group, 0, Long.MAX_VALUE, 2, 3);
        assertThat(seqs(oldest)).containsExactly(1L);
        assertThat(oldest.next()).isEmpty();

        MessagePage newer = history.after(group, 0, Long.MAX_VALUE, 2, 3);
        assertThat(seqs(newer)).containsExactly(3L, 4L, 5L);
        assertThat(newer.next()).hasValue(5);
        assertThat(history.after(group, 0, Long.MAX_VALUE, 5, 3).next()).isEmpty();

        assertThat(seqs(history.latest(group, 4, Long.MAX_VALUE, 50)))
                .as("arrivé au serverSeq 4")
                .containsExactly(5L, 6L, 7L);
        assertThat(seqs(history.before(group, 4, Long.MAX_VALUE, 6, 50))).containsExactly(5L);
        assertThat(history.before(group, 4, Long.MAX_VALUE, 6, 50).next()).isEmpty();
        assertThat(seqs(history.after(group, 4, Long.MAX_VALUE, 0, 50))).containsExactly(5L, 6L, 7L);
    }

    @Test
    @DisplayName(
            "CNV-04 : non-lus des autres après l'arrivée et le pointeur, dernier senderSeq du membre, dernier message visible")
    void cnv04Activity() {
        conversationOf(6);
        UUID empty = TestRelations.group(jdbc, alice, bob);

        Map<UUID, MessageActivity> seen = activity.activity(
                new UserId(alice),
                List.of(new Window(group, 0, 2, Long.MAX_VALUE), new Window(empty, 0, 0, Long.MAX_VALUE)));

        MessageActivity groupActivity = seen.get(group);
        assertThat(groupActivity.unreadCount())
                .as("messages de Bob après 2 : 4 et 6")
                .isEqualTo(2);
        assertThat(groupActivity.lastSenderSeq()).hasValue(5);
        assertThat(groupActivity.last())
                .hasValueSatisfying(last -> assertThat(last.serverSeq()).isEqualTo(6));
        MessageActivity none = seen.get(empty);
        assertThat(none.unreadCount()).isZero();
        assertThat(none.lastSenderSeq()).isEmpty();
        assertThat(none.last()).isEmpty();

        MessageActivity late = activity.activity(new UserId(alice), List.of(new Window(group, 6, 0, Long.MAX_VALUE)))
                .get(group);
        assertThat(late.unreadCount()).as("arrivé après tout").isZero();
        assertThat(late.last()).isEmpty();
    }

    @Test
    @DisplayName("FRD-10 : date du dernier message, et messages reçus depuis 30 jours exactement")
    void frd10Stats() {
        Instant since = NOW.minus(Duration.ofDays(30));
        messages.store(message(group, 1, alice, 1, since.minus(Duration.ofMinutes(1))));
        messages.store(message(group, 2, bob, 1, since));
        messages.store(message(group, 3, alice, 2, NOW.minus(Duration.ofHours(1))));
        UUID empty = TestRelations.group(jdbc, alice, bob);

        Map<UUID, InteractionCount> counted = stats.stats(List.of(group, empty), since);

        assertThat(counted).containsOnlyKeys(group);
        assertThat(counted.get(group).count()).isEqualTo(2);
        assertThat(counted.get(group).last())
                .hasValue(NOW.minus(Duration.ofHours(1)).truncatedTo(ChronoUnit.MILLIS));
        assertThat(stats.stats(List.of(), since)).isEmpty();
    }

    @Test
    @DisplayName("CNV-07 : en SQL, ni historique, ni non-lu, ni aperçu d'après le départ du lecteur")
    void cnv07CeilingInSql() {
        conversationOf(6);

        assertThat(seqs(history.latest(group, 0, 4, 50))).containsExactly(1L, 2L, 3L, 4L);
        assertThat(seqs(history.before(group, 0, 4, 99, 50))).containsExactly(1L, 2L, 3L, 4L);
        assertThat(seqs(history.after(group, 0, 4, 2, 50))).containsExactly(3L, 4L);
        assertThat(seqs(history.after(group, 0, 4, 4, 50))).isEmpty();
        MessageActivity gone = activity.activity(new UserId(alice), List.of(new Window(group, 0, 0, 4)))
                .get(group);
        assertThat(gone.unreadCount()).as("messages de Bob 2 et 4").isEqualTo(2);
        assertThat(gone.last())
                .hasValueSatisfying(last -> assertThat(last.serverSeq()).isEqualTo(4));
    }
}
